import os
import threading
import time
from typing import List, Optional
import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import create_engine, text

from app.core.security import require_roles

router = APIRouter(dependencies=[Depends(require_roles("AUDITOR", "SUPER_ADMIN"))])

OLLAMA_URL = os.getenv("OLLAMA_BASE_URL", "http://ollama:11434")
LLM_MODEL = os.getenv("OLLAMA_LLM_MODEL", "qwen3:8b")
EMBED_MODEL = os.getenv("OLLAMA_EMBED_MODEL", "bge-m3")
DATABASE_URL = os.getenv(
    "DATABASE_URL",
    f"postgresql://{os.getenv('POSTGRES_USER', 'ct_admin')}:{os.getenv('POSTGRES_PASSWORD', '')}@postgres:5432/{os.getenv('POSTGRES_DB', 'cybertrust_grc')}",
).replace("postgresql+asyncpg://", "postgresql://")

engine_db = create_engine(DATABASE_URL, pool_pre_ping=True)

# Sans carte graphique, charger le modele prend plusieurs minutes et Ollama annule le chargement
# si l'appelant se deconnecte : une question ne doit donc jamais le declencher elle-meme. Un fil
# de fond charge les deux modeles sans limite courte, et keep_alive les garde en memoire.
# num_ctx doit rester identique partout, sinon Ollama recharge le modele.
KEEP_ALIVE = "4h"
LLM_CONTEXT = 2048
LOADING_ENGINE = "Extraits du corpus, sans IA : le modèle se charge encore, réessayez dans quelques minutes"
FAILED_ENGINE = "Extraits du corpus, sans IA : le modèle n'a pas répondu"
_preload_lock = threading.Lock()


def _preload_models():
    if not _preload_lock.acquire(blocking=False):
        return
    try:
        for _ in range(20):
            try:
                llm = {"model": LLM_MODEL, "keep_alive": KEEP_ALIVE, "options": {"num_ctx": LLM_CONTEXT}}
                ok = httpx.post(f"{OLLAMA_URL}/api/generate", json=llm, timeout=1800).status_code == 200
                emb = {"model": EMBED_MODEL, "prompt": "ok", "keep_alive": KEEP_ALIVE}
                ok = httpx.post(f"{OLLAMA_URL}/api/embeddings", json=emb, timeout=1800).status_code == 200 and ok
                if ok:
                    return
            except httpx.HTTPError:
                pass
            time.sleep(30)  # Ollama demarre, ou les modeles sont encore en telechargement.
    finally:
        _preload_lock.release()


def start_model_preload():
    threading.Thread(target=_preload_models, daemon=True).start()


async def _models_ready() -> bool:
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            loaded = [m["name"] for m in (await client.get(f"{OLLAMA_URL}/api/ps")).json().get("models", [])]
    except (httpx.HTTPError, ValueError, KeyError):
        loaded = []
    ready = all(any(n == w or n == f"{w}:latest" for n in loaded) for w in (LLM_MODEL, EMBED_MODEL))
    if not ready:
        start_model_preload()
    return ready

NORMATIVE_CORPUS = [
    {"framework": "ISO/IEC 27001:2022", "control_code": "ISO A.5.1", "title": "Politiques de sécurité (PSSI)", "content": "Définir, approuver et publier une PSSI revue annuellement."},
    {"framework": "ISO/IEC 27001:2022", "control_code": "ISO A.5.15 & A.8.5", "title": "Contrôle d'accès & MFA", "content": "Moindre privilège, besoin d'en connaître et authentification multifacteur (MFA) obligatoire."},
    {"framework": "ISO/IEC 27001:2022", "control_code": "ISO A.8.13", "title": "Sauvegarde et résilience", "content": "Sauvegardes chiffrées (AES-256) selon la règle 3-2-1 testées périodiquement."},
    {"framework": "NIST CSF 2.0", "control_code": "NIST PR.DS-01 / PR.DS-02", "title": "Protection des données", "content": "Chiffrement TLS 1.3 en transit et AES-256-GCM côté client."},
    {"framework": "Directive ANC", "control_code": "ANC-01 & ANC-04", "title": "Souveraineté & Continuité", "content": "Hébergement souverain, PCA et sécurité DNS/HTTP (SPF, DMARC p=reject, HSTS, CSP)."},
    {"framework": "Directive ANC", "control_code": "ANC-07", "title": "Notification des incidents (72h)", "content": "Journalisation chaînée SHA-256 et signalement sous 72 heures."},
]

class RagQueryRequest(BaseModel):
    question: str
    tenant_id: str = "Tenant #01"
    organization_name: str = "Banque Nationale"
    framework_filter: Optional[str] = None

class PolicyGenRequest(BaseModel):
    policy_type: str
    organization_name: str
    sector: str = "Finance"
    tenant_id: str = "Tenant #01"
    asm_gaps: List[str] = []

async def _get_embedding(prompt_text: str) -> Optional[List[float]]:
    try:
        async with httpx.AsyncClient(timeout=30.0) as client:
            res = await client.post(f"{OLLAMA_URL}/api/embeddings", json={"model": EMBED_MODEL, "prompt": prompt_text, "keep_alive": KEEP_ALIVE})
            if res.status_code == 200:
                return res.json().get("embedding")
    except Exception:
        return None
    return None

async def _ensure_pgvector_seeded():
    try:
        with engine_db.begin() as conn:
            count = conn.execute(text("SELECT COUNT(*) FROM rag_knowledge_chunks WHERE tenant_id IS NULL")).scalar()
            if count and count > 0:
                return
            for item in NORMATIVE_CORPUS:
                emb = await _get_embedding(f"{item['framework']} {item['control_code']} {item['title']} {item['content']}")
                if emb:
                    vec_str = "[" + ",".join(str(x) for x in emb) + "]"
                    conn.execute(
                        text("INSERT INTO rag_knowledge_chunks (tenant_id, framework, control_code, title, content, embedding) VALUES (NULL, :fw, :cc, :ti, :co, CAST(:vec AS vector))"),
                        {"fw": item["framework"], "cc": item["control_code"], "ti": item["title"], "co": item["content"], "vec": vec_str},
                    )
    except Exception:
        pass

_FRAMEWORK_KEYWORDS = {"ISO": "ISO", "NIST": "NIST", "ANC": "ANC"}


def _matches_framework(framework: str, framework_filter: Optional[str]) -> bool:
    """Le filtre envoye par le copilote (ISO/NIST/ANC/ALL) etait recu mais jamais applique
    (constat #16) : ni la requete pgvector ni le repli statique ne le respectaient."""
    if not framework_filter or framework_filter == "ALL":
        return True
    keyword = _FRAMEWORK_KEYWORDS.get(framework_filter.upper())
    return keyword is not None and keyword.lower() in framework.lower()


async def _retrieve_chunks(query: str, tenant_id: str, framework_filter: Optional[str] = None, use_model: bool = True):
    if use_model:
        await _ensure_pgvector_seeded()
    q_emb = await _get_embedding(query) if use_model else None
    if q_emb:
        try:
            vec_str = "[" + ",".join(str(x) for x in q_emb) + "]"
            with engine_db.connect() as conn:
                rows = conn.execute(
                    text("SELECT framework, control_code, title, content FROM rag_knowledge_chunks WHERE (tenant_id IS NULL OR tenant_id = :tid) AND embedding IS NOT NULL ORDER BY embedding <=> CAST(:vec AS vector) LIMIT 12"),
                    {"tid": tenant_id, "vec": vec_str},
                ).fetchall()
                filtered = [
                    {"framework": r[0], "control_code": r[1], "title": r[2], "content": r[3]}
                    for r in rows if _matches_framework(r[0], framework_filter)
                ]
                if filtered:
                    return filtered[:3]
        except Exception:
            pass
    fallback = [c for c in NORMATIVE_CORPUS if _matches_framework(c["framework"], framework_filter)]
    return (fallback or NORMATIVE_CORPUS)[:3]

async def _call_qwen3(prompt: str, max_tokens: int) -> Optional[str]:
    try:
        async with httpx.AsyncClient(timeout=300.0) as client:
            resp = await client.post(
                f"{OLLAMA_URL}/api/generate",
                # think=False : qwen3 redige sinon un long raisonnement cache avant de repondre.
                json={"model": LLM_MODEL, "prompt": prompt, "stream": False, "think": False, "keep_alive": KEEP_ALIVE,
                      "options": {"temperature": 0.2, "num_ctx": LLM_CONTEXT, "num_predict": max_tokens}},
            )
            if resp.status_code == 200:
                return resp.json().get("response", "").strip()
    except Exception:
        return None
    return None

@router.post("/ask")
async def ask_sovereign_rag(req: RagQueryRequest):
    ready = await _models_ready()
    sources = await _retrieve_chunks(req.question, req.tenant_id, req.framework_filter, use_model=ready)
    ctx = "\n".join([f"- [{s['control_code']} | {s['framework']}] {s['title']}: {s['content']}" for s in sources])
    prompt = f"Tu es l'expert GRC de CyberTrust inc ({req.organization_name} / {req.tenant_id}). Réponds en français en 4 phrases maximum, sans titre ni liste, en citant le code des sources utiles. Ne parle pas du RSSI et ne dis jamais qu'une mesure a été validée.\n\nSOURCES:\n{ctx}\n\nQUESTION: {req.question}"
    ans = await _call_qwen3(prompt, 260) if ready else None
    engine = f"Ollama ({LLM_MODEL} + {EMBED_MODEL}) • PostgreSQL pgvector"
    if not ans:
        engine = FAILED_ENGINE if ready else LOADING_ENGINE
        ans = "\n".join([f"• **{s['control_code']} ({s['framework']})** : {s['content']}" for s in sources])
    # Mention fixe, jamais redigee par le modele : il affirmait que le RSSI avait valide.
    ans += "\n\nÀ faire valider par le RSSI avant tout usage."
    if any("ANC" in s["framework"] for s in sources):
        ans += " Les codes ANC sont provisoires, dans l'attente de la source officielle."
    return {"answer": ans, "engine": engine, "tenant_scope": req.tenant_id, "citations": sources}

@router.post("/generate-policy")
async def generate_sovereign_policy(req: PolicyGenRequest):
    sources = NORMATIVE_CORPUS[:4]
    gaps = ", ".join(req.asm_gaps) if req.asm_gaps else "Renforcement CSP HTTP et revue trimestrielle IAM"
    prompt = f"Rédige un modèle opérationnel de {req.policy_type} en français pour {req.organization_name} ({req.sector}) aligné ISO 27001, NIST CSF 2.0 et ANC, incluant : {gaps}."
    ready = await _models_ready()
    draft = await _call_qwen3(prompt, 800) if ready else None
    engine = f"Ollama ({LLM_MODEL} + {EMBED_MODEL}) • PostgreSQL pgvector"
    if not draft:
        engine = (FAILED_ENGINE if ready else LOADING_ENGINE).replace("Extraits du corpus", "Texte type")
        draft = f"MODÈLE {req.policy_type} — {req.organization_name.upper()}\n1. Gouvernance & MFA (ISO A.5.1/A.5.15)\n2. TLS 1.3 & AES-256-GCM (NIST PR.DS)\n3. Remédiation : {gaps}\n4. Sauvegardes & Incident 72h (ISO A.8.13/ANC-07)"
    return {"policy_type": req.policy_type, "organization_name": req.organization_name, "engine": engine, "document_text": draft, "citations": sources}
