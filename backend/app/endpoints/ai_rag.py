import os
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
            res = await client.post(f"{OLLAMA_URL}/api/embeddings", json={"model": EMBED_MODEL, "prompt": prompt_text})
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


async def _retrieve_chunks(query: str, tenant_id: str, framework_filter: Optional[str] = None):
    await _ensure_pgvector_seeded()
    q_emb = await _get_embedding(query)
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

async def _call_qwen3(prompt: str) -> Optional[str]:
    try:
        async with httpx.AsyncClient(timeout=120.0) as client:
            resp = await client.post(
                f"{OLLAMA_URL}/api/generate",
                json={"model": LLM_MODEL, "prompt": prompt, "stream": False, "options": {"temperature": 0.2}},
            )
            if resp.status_code == 200:
                return resp.json().get("response", "").strip()
    except Exception:
        return None
    return None

@router.post("/ask")
async def ask_sovereign_rag(req: RagQueryRequest):
    sources = await _retrieve_chunks(req.question, req.tenant_id, req.framework_filter)
    ctx = "\n".join([f"- [{s['control_code']} | {s['framework']}] {s['title']}: {s['content']}" for s in sources])
    prompt = f"Tu es l'expert GRC de CyberTrust inc ({req.organization_name} / {req.tenant_id}). Réponds en français de façon concise et structurée en citant ces sources et en rappelant la validation humaine RSSI.\n\nSOURCES:\n{ctx}\n\nQUESTION: {req.question}"
    ans = await _call_qwen3(prompt)
    engine = f"Ollama ({LLM_MODEL} + {EMBED_MODEL}) • PostgreSQL pgvector"
    if not ans:
        engine = "Moteur RAG Normatif CyberTrust inc"
        ans = "\n".join([f"• **{s['control_code']} ({s['framework']})** : {s['content']}" for s in sources])
    return {"answer": ans, "engine": engine, "tenant_scope": req.tenant_id, "citations": sources}

@router.post("/generate-policy")
async def generate_sovereign_policy(req: PolicyGenRequest):
    sources = NORMATIVE_CORPUS[:4]
    gaps = ", ".join(req.asm_gaps) if req.asm_gaps else "Renforcement CSP HTTP et revue trimestrielle IAM"
    prompt = f"Rédige un modèle opérationnel de {req.policy_type} en français pour {req.organization_name} ({req.sector}) aligné ISO 27001, NIST CSF 2.0 et ANC, incluant : {gaps}."
    draft = await _call_qwen3(prompt)
    engine = f"Ollama ({LLM_MODEL} + {EMBED_MODEL}) • PostgreSQL pgvector"
    if not draft:
        engine = "Générateur Normatif CyberTrust inc"
        draft = f"MODÈLE {req.policy_type} — {req.organization_name.upper()}\n1. Gouvernance & MFA (ISO A.5.1/A.5.15)\n2. TLS 1.3 & AES-256-GCM (NIST PR.DS)\n3. Remédiation : {gaps}\n4. Sauvegardes & Incident 72h (ISO A.8.13/ANC-07)"
    return {"policy_type": req.policy_type, "organization_name": req.organization_name, "engine": engine, "document_text": draft, "citations": sources}
