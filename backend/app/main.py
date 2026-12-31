import re
import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import FastAPI, HTTPException, Depends, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, field_validator
from sqlalchemy.orm import Session

from sqlalchemy import text

from app.core.database import (
    init_db, get_db, resolve_tenant_org_id, write_audit_log, set_rls_session,
    Organization, AppUser, Engagement, EvidenceDocument, GrcAudit, AsmScan,
)
from app.core.security import AuthenticatedUser, verify_bearer_token, require_roles
from app.services.asm_scanner import run_full_asm_scan, SsrfBlockedError
from app.services.grc_engine import GRCAuditInput, evaluate_grc_maturity
from app.services.vault_storage import upload_encrypted_blob, download_encrypted_blob
from app.services.pdf_report import build_executive_pdf

app = FastAPI(
    title="CyberTrust GRC API",
    description="API Souveraine d'Audit GRC, ASM et Protection des Données — CyberTrust - CT inc",
    version="1.3.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000", "https://localhost:8443"],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup():
    init_db()
    ai_rag.start_model_preload()


STAFF_ROLES = ("AUDITOR", "SUPER_ADMIN")
# Separation des taches : l'auditeur produit l'audit, le RSSI (SUPER_ADMIN) le controle. Les
# routes qui produisent exigent AUDIT_ROLE, l'avis final exige RSSI_ROLE ; la lecture est commune.
AUDIT_ROLE = "AUDITOR"
RSSI_ROLE = "SUPER_ADMIN"
ANY_ROLE = ("AUDITOR", "SUPER_ADMIN", "CLIENT_RSSI", "CLIENT_VIEWER")


def get_or_create_org(db: Session, company_name: str, sector: str, domain: str) -> Organization:
    org = db.query(Organization).filter(Organization.domain == domain).first()
    if org:
        return org
    count = db.query(Organization).count()
    org = Organization(
        tenant_code=f"Tenant #{count + 1:02d}",
        name=company_name,
        sector=sector,
        domain=domain,
    )
    db.add(org)
    db.flush()
    return org


def get_or_create_client_user(db: Session, org_id: str, email: str, role: str = "CLIENT_RSSI") -> AppUser:
    user = db.query(AppUser).filter(AppUser.email == email).first()
    if user:
        if not user.org_id:
            user.org_id = org_id
        return user
    user = AppUser(org_id=org_id, email=email, role=role)
    db.add(user)
    db.flush()
    return user


@app.get("/health")
def health_check():
    return {"status": "healthy", "company": "CyberTrust - CT inc", "persistence": "PostgreSQL + S3"}


# ---------------------------------------------------------------------------
# Organisations (pour les selecteurs de tenant cote GRC console)
# ---------------------------------------------------------------------------

@app.get("/api/v1/organizations")
def list_organizations(db: Session = Depends(get_db), user: AuthenticatedUser = Depends(require_roles(*STAFF_ROLES))):
    orgs = db.query(Organization).order_by(Organization.created_at.desc()).all()
    return [{"id": o.id, "tenant_code": o.tenant_code, "name": o.name, "sector": o.sector, "domain": o.domain} for o in orgs]


# ---------------------------------------------------------------------------
# Dossiers client / Offres / NDA / Validation RSSI (remplace le localStorage)
# ---------------------------------------------------------------------------

class CreateEngagementRequest(BaseModel):
    company_name: str
    sector: str
    domain: str
    client_email: str
    offer_title: str
    offer_price: str
    frameworks: list[str] = ["ISO 27001", "NIST CSF 2.0", "Directive ANC"]


def _engagement_to_dict(e: Engagement, org: Organization) -> dict:
    return {
        "id": e.id,
        "tenant_code": org.tenant_code,
        "company_name": org.name,
        "sector": org.sector,
        "domain": org.domain,
        "org_id": e.org_id,
        "offer_title": e.offer_title,
        "offer_price": e.offer_price,
        "frameworks": e.frameworks,
        "stage": e.stage,
        "created_at": e.created_at.isoformat(),
        "nda_signed_by": e.nda_signed_by,
        "nda_signed_role": e.nda_signed_role,
        "nda_signed_at": e.nda_signed_at.isoformat() if e.nda_signed_at else None,
        "nda_sha256": e.nda_sha256,
        "auditor_summary": e.auditor_summary,
        "auditor_submitted_at": e.auditor_submitted_at.isoformat() if e.auditor_submitted_at else None,
        "rssi_decision": e.rssi_decision,
        "rssi_opinion": e.rssi_opinion,
        "rssi_signed_by": e.rssi_signed_by,
        "rssi_validated_at": e.rssi_validated_at.isoformat() if e.rssi_validated_at else None,
        "report_signature_sha256": e.report_signature_sha256,
    }


@app.post("/api/v1/engagements")
def create_engagement(
    payload: CreateEngagementRequest,
    db: Session = Depends(get_db),
    user: AuthenticatedUser = Depends(require_roles(AUDIT_ROLE)),
):
    set_rls_session(db, user.email, user.roles)
    domain = payload.domain.strip().lower()
    org = get_or_create_org(db, payload.company_name.strip(), payload.sector, domain)
    get_or_create_client_user(db, org.id, payload.client_email.strip().lower())

    engagement = Engagement(
        org_id=org.id,
        offer_title=payload.offer_title,
        offer_price=payload.offer_price,
        frameworks=payload.frameworks,
        stage="OFFRE_ENVOYEE",
        created_by_email=user.email,
    )
    db.add(engagement)
    db.flush()
    db.refresh(engagement)
    db.commit()

    write_audit_log(db, org.id, user.sub, user.email, "ENGAGEMENT_CREATED", "engagement", engagement.id, "SUCCESS",
                     {"company_name": org.name, "domain": domain})
    return _engagement_to_dict(engagement, org)


@app.get("/api/v1/engagements")
def list_engagements(
    db: Session = Depends(get_db),
    user: AuthenticatedUser = Depends(verify_bearer_token),
):
    set_rls_session(db, user.email, user.roles)
    query = db.query(Engagement, Organization).join(Organization, Engagement.org_id == Organization.id)
    if not user.has_role(*STAFF_ROLES):
        org_id = resolve_tenant_org_id(db, user.email, "CLIENT_RSSI")
        query = query.filter(Engagement.org_id == org_id)
    rows = query.order_by(Engagement.created_at.desc()).all()
    return [_engagement_to_dict(e, o) for e, o in rows]


def _get_engagement_scoped(db: Session, engagement_id: str, user: AuthenticatedUser) -> tuple[Engagement, Organization]:
    set_rls_session(db, user.email, user.roles)
    row = (
        db.query(Engagement, Organization)
        .join(Organization, Engagement.org_id == Organization.id)
        .filter(Engagement.id == engagement_id)
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Dossier introuvable.")
    engagement, org = row
    if not user.has_role(*STAFF_ROLES):
        allowed_org_id = resolve_tenant_org_id(db, user.email, "CLIENT_RSSI")
        if engagement.org_id != allowed_org_id:
            raise HTTPException(status_code=403, detail="Ce dossier n'appartient pas a votre organisation.")
    return engagement, org


class SignNdaRequest(BaseModel):
    signer_name: str
    signer_role: str
    nda_object_key: str
    nda_sha256: str


@app.post("/api/v1/engagements/{engagement_id}/nda")
def sign_nda(
    engagement_id: str,
    payload: SignNdaRequest,
    db: Session = Depends(get_db),
    user: AuthenticatedUser = Depends(verify_bearer_token),
):
    engagement, org = _get_engagement_scoped(db, engagement_id, user)
    engagement.stage = "NDA_SIGNE_EN_COURS_AUDIT"
    engagement.nda_signed_by = payload.signer_name
    engagement.nda_signed_role = payload.signer_role
    engagement.nda_signed_at = datetime.now(timezone.utc)
    engagement.nda_object_key = payload.nda_object_key
    engagement.nda_sha256 = payload.nda_sha256
    db.flush()
    db.refresh(engagement)
    db.commit()

    write_audit_log(db, org.id, user.sub, user.email, "NDA_SIGNED", "engagement", engagement.id, "SUCCESS",
                     {"signer": payload.signer_name, "sha256": payload.nda_sha256})
    return _engagement_to_dict(engagement, org)


class SubmitAuditRequest(BaseModel):
    summary: str


@app.post("/api/v1/engagements/{engagement_id}/submit-audit")
def submit_audit(
    engagement_id: str,
    payload: SubmitAuditRequest,
    db: Session = Depends(get_db),
    user: AuthenticatedUser = Depends(require_roles(AUDIT_ROLE)),
):
    engagement, org = _get_engagement_scoped(db, engagement_id, user)
    if engagement.stage != "NDA_SIGNE_EN_COURS_AUDIT":
        raise HTTPException(status_code=409, detail="La synthese ne peut etre transmise que pendant l'audit, une seule fois.")
    engagement.stage = "EN_ATTENTE_VALIDATION_RSSI"
    engagement.auditor_summary = payload.summary
    engagement.auditor_submitted_at = datetime.now(timezone.utc)
    db.flush()
    db.refresh(engagement)
    db.commit()

    write_audit_log(db, org.id, user.sub, user.email, "AUDIT_SUBMITTED_TO_RSSI", "engagement", engagement.id, "SUCCESS", {})
    return _engagement_to_dict(engagement, org)


class RssiValidateRequest(BaseModel):
    decision: str
    opinion: str

    @field_validator("decision")
    @classmethod
    def validate_decision(cls, v: str) -> str:
        if v not in ("APPROUVE", "RESERVES"):
            raise ValueError("decision doit etre APPROUVE ou RESERVES")
        return v


@app.post("/api/v1/engagements/{engagement_id}/rssi-validate")
async def rssi_validate(
    engagement_id: str,
    payload: RssiValidateRequest,
    db: Session = Depends(get_db),
    user: AuthenticatedUser = Depends(require_roles(RSSI_ROLE)),
):
    if user.has_role(AUDIT_ROLE):
        raise HTTPException(status_code=403, detail="Un compte auditeur ne peut pas valider un audit, meme s'il a aussi le role RSSI.")
    engagement, org = _get_engagement_scoped(db, engagement_id, user)
    if engagement.stage != "EN_ATTENTE_VALIDATION_RSSI":
        raise HTTPException(status_code=409, detail="L'avis du RSSI exige une synthese transmise par l'auditeur, et ne se rend qu'une fois.")
    validated_at = datetime.now(timezone.utc)

    import hashlib
    signature_payload = f"{engagement.id}|{org.name}|{payload.decision}|{payload.opinion}|{validated_at.isoformat()}"
    signature_sha256 = hashlib.sha256(signature_payload.encode()).hexdigest()

    engagement.stage = "LIVRE_AU_CLIENT"
    engagement.rssi_decision = payload.decision
    engagement.rssi_opinion = payload.opinion
    engagement.rssi_signed_by = f"{user.email} (RSSI/COMSI — CyberTrust inc)"
    engagement.rssi_validated_at = validated_at
    engagement.report_signature_sha256 = signature_sha256
    db.flush()
    db.refresh(engagement)
    db.commit()

    write_audit_log(db, org.id, user.sub, user.email, "RSSI_VALIDATED_AND_DELIVERED", "engagement", engagement.id, "SUCCESS",
                     {"decision": payload.decision, "signature_sha256": signature_sha256})
    return _engagement_to_dict(engagement, org)


# ---------------------------------------------------------------------------
# Evaluation GRC (score de maturite) + export PDF
# ---------------------------------------------------------------------------

@app.post("/api/v1/grc/evaluate")
def api_evaluate_grc(
    payload: GRCAuditInput,
    org_id: Optional[str] = None,
    db: Session = Depends(get_db),
    user: AuthenticatedUser = Depends(require_roles(AUDIT_ROLE)),
):
    set_rls_session(db, user.email, user.roles)
    result = evaluate_grc_maturity(payload)
    record = GrcAudit(
        org_id=org_id,
        organization_name=result["organization"],
        sector=result["sector"],
        maturity_score=result["maturity_score"],
        maturity_level=result["maturity_level"],
        iso27001_alignment=result["iso27001_alignment"],
        nist_csf_alignment=result["nist_csf_alignment"],
        remediation_plan=result["remediation_plan"],
        evaluated_by_email=user.email,
    )
    db.add(record)
    db.flush()
    db.refresh(record)
    db.commit()
    result["id"] = record.id
    if org_id:
        write_audit_log(db, org_id, user.sub, user.email, "GRC_EVALUATED", "grc_audit", record.id, "SUCCESS",
                         {"maturity_score": result["maturity_score"]})
    return result


@app.get("/api/v1/grc/history")
def api_grc_history(db: Session = Depends(get_db), user: AuthenticatedUser = Depends(require_roles(*STAFF_ROLES))):
    set_rls_session(db, user.email, user.roles)
    rows = db.query(GrcAudit).order_by(GrcAudit.created_at.desc()).limit(10).all()
    return [
        {
            "id": r.id, "organization": r.organization_name, "sector": r.sector,
            "maturity_score": r.maturity_score, "maturity_level": r.maturity_level,
            "iso27001_alignment": r.iso27001_alignment, "nist_csf_alignment": r.nist_csf_alignment,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]


@app.post("/api/v1/grc/report/pdf")
def api_export_grc_pdf(
    payload: GRCAuditInput,
    db: Session = Depends(get_db),
    user: AuthenticatedUser = Depends(require_roles(AUDIT_ROLE)),
):
    """Export PDF a partir d'un formulaire REMPLI PAR L'AUDITEUR (reponses reelles saisies
    dans la console GRC) : legitime, car ce n'est pas une donnee renvoyee par le client."""
    result = evaluate_grc_maturity(payload)
    result["id"] = str(uuid.uuid4())
    pdf_bytes = build_executive_pdf(result)
    safe_org = re.sub(r"[^a-zA-Z0-9_-]", "_", payload.organization_name)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="Rapport_Audit_CyberTrust_{safe_org}.pdf"'},
    )


@app.get("/api/v1/grc/report/pdf/engagement/{engagement_id}")
def api_export_engagement_pdf(
    engagement_id: str,
    db: Session = Depends(get_db),
    user: AuthenticatedUser = Depends(verify_bearer_token),
):
    """Export PDF cote PORTAIL CLIENT : tire les VRAIES dernieres donnees persistees
    (dernier GrcAudit de l'org + decision RSSI reelle de l'engagement), jamais un
    formulaire fixe envoye par le navigateur (constat #14)."""
    engagement, org = _get_engagement_scoped(db, engagement_id, user)
    if engagement.stage != "LIVRE_AU_CLIENT":
        raise HTTPException(status_code=409, detail="Le rapport n'a pas encore ete valide par le RSSI.")

    latest_audit = (
        db.query(GrcAudit)
        .filter(GrcAudit.org_id == org.id)
        .order_by(GrcAudit.created_at.desc())
        .first()
    )
    result = {
        "organization": org.name,
        "sector": org.sector,
        "id": engagement.id,
        "maturity_score": latest_audit.maturity_score if latest_audit else 0,
        "maturity_level": latest_audit.maturity_level if latest_audit else "Non evalue",
        "iso27001_alignment": latest_audit.iso27001_alignment if latest_audit else 0,
        "nist_csf_alignment": latest_audit.nist_csf_alignment if latest_audit else 0,
        "remediation_plan": latest_audit.remediation_plan if latest_audit else [],
        "rssi_decision": engagement.rssi_decision,
        "rssi_signed_by": engagement.rssi_signed_by,
    }
    pdf_bytes = build_executive_pdf(result)
    safe_org = re.sub(r"[^a-zA-Z0-9_-]", "_", org.name)

    write_audit_log(db, org.id, user.sub, user.email, "PDF_DOWNLOADED", "engagement", engagement.id, "SUCCESS", {})
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="Rapport_Audit_CyberTrust_{safe_org}.pdf"'},
    )


# ---------------------------------------------------------------------------
# Scanner ASM (anti-SSRF reel, voir app/services/asm_scanner.py)
# ---------------------------------------------------------------------------

class DomainScanRequest(BaseModel):
    domain: str
    org_id: Optional[str] = None

    @field_validator("domain")
    @classmethod
    def validate_domain(cls, v: str) -> str:
        clean = v.replace("https://", "").replace("http://", "").split("/")[0].strip().lower()
        if not re.match(r"^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,10}$", clean):
            raise ValueError("Nom de domaine invalide.")
        return clean


@app.post("/api/v1/asm/scan")
def api_scan_domain(
    payload: DomainScanRequest,
    db: Session = Depends(get_db),
    user: AuthenticatedUser = Depends(require_roles(AUDIT_ROLE)),
):
    set_rls_session(db, user.email, user.roles)
    try:
        result = run_full_asm_scan(payload.domain)
    except SsrfBlockedError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Erreur lors du scan ASM: {str(exc)}")

    record = AsmScan(
        org_id=payload.org_id,
        target_domain=result["target_domain"],
        asm_score=result["asm_score"],
        risk_level=result["risk_level"],
        details=result,
        scanned_by_email=user.email,
    )
    db.add(record)
    db.flush()
    db.refresh(record)
    db.commit()
    result["id"] = record.id

    if payload.org_id:
        write_audit_log(db, payload.org_id, user.sub, user.email, "ASM_SCAN_EXECUTED", "asm_scan", record.id, "SUCCESS",
                         {"domain": result["target_domain"], "score": result["asm_score"]})
    return result


@app.get("/api/v1/asm/history")
def api_asm_history(db: Session = Depends(get_db), user: AuthenticatedUser = Depends(require_roles(*STAFF_ROLES))):
    set_rls_session(db, user.email, user.roles)
    rows = db.query(AsmScan).order_by(AsmScan.scanned_at.desc()).limit(10).all()
    return [{"id": r.id, "target_domain": r.target_domain, "asm_score": r.asm_score, "risk_level": r.risk_level} for r in rows]


# ---------------------------------------------------------------------------
# Coffre-fort Zero-Knowledge (le serveur ne voit jamais que des blobs chiffres)
# ---------------------------------------------------------------------------

@app.post("/api/v1/vault/upload")
async def api_vault_upload(
    file: UploadFile = File(...),
    encrypted_filename: str = Form(...),
    sha256_hash: str = Form(...),
    iv_base64: str = Form(...),
    salt_base64: str = Form(...),
    classification: str = Form("Strictement Confidentiel"),
    engagement_id: Optional[str] = Form(None),
    requirement_codes: Optional[str] = Form(None),
    is_nda: bool = Form(False),
    org_id: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    user: AuthenticatedUser = Depends(verify_bearer_token),
):
    set_rls_session(db, user.email, user.roles)
    target_org_id = resolve_tenant_org_id(db, user.email, "CLIENT_RSSI", org_id) if not user.has_role(*STAFF_ROLES) else org_id

    cipher_bytes = await file.read()
    object_key = f"{uuid.uuid4()}_{encrypted_filename}"
    upload_encrypted_blob(object_key, cipher_bytes)

    codes = []
    if requirement_codes:
        codes = [c.strip() for c in requirement_codes.split(",") if c.strip()]

    record = EvidenceDocument(
        org_id=target_org_id,
        engagement_id=engagement_id,
        s3_object_key=object_key,
        encrypted_filename=encrypted_filename,
        sha256_hash=sha256_hash,
        iv_base64=iv_base64,
        salt_base64=salt_base64,
        classification=classification,
        requirement_codes=codes,
        is_nda=is_nda,
        uploaded_by_email=user.email,
        size_bytes=len(cipher_bytes),
    )
    db.add(record)
    db.flush()
    db.refresh(record)
    db.commit()

    write_audit_log(db, target_org_id or "GLOBAL", user.sub, user.email, "VAULT_UPLOAD", "evidence_document", record.id, "SUCCESS",
                     {"sha256": sha256_hash, "is_nda": is_nda, "classification": classification})
    return {
        "id": record.id,
        "encrypted_filename": record.encrypted_filename,
        "sha256_hash": record.sha256_hash,
        "iv_base64": record.iv_base64,
        "salt_base64": record.salt_base64,
        "classification": record.classification,
        "size_bytes": record.size_bytes,
        "requirement_codes": record.requirement_codes,
        "validation_status": record.validation_status,
        "created_at": record.created_at.isoformat(),
        "is_nda": record.is_nda,
        "engagement_id": record.engagement_id,
        "org_id": record.org_id,
    }


@app.get("/api/v1/vault/list")
def api_vault_list(
    engagement_id: Optional[str] = None,
    db: Session = Depends(get_db),
    user: AuthenticatedUser = Depends(verify_bearer_token),
):
    set_rls_session(db, user.email, user.roles)
    query = db.query(EvidenceDocument)
    if not user.has_role(*STAFF_ROLES):
        org_id = resolve_tenant_org_id(db, user.email, "CLIENT_RSSI")
        query = query.filter(EvidenceDocument.org_id == org_id)
    if engagement_id:
        query = query.filter(EvidenceDocument.engagement_id == engagement_id)
    rows = query.order_by(EvidenceDocument.created_at.desc()).limit(50).all()
    return [
        {
            "id": r.id, "name": r.encrypted_filename, "sha256_hash": r.sha256_hash,
            "size_bytes": r.size_bytes, "classification": r.classification,
            "requirement_codes": r.requirement_codes, "validation_status": r.validation_status,
            "reviewer_note": r.reviewer_note, "uploaded_by_email": r.uploaded_by_email,
            "created_at": r.created_at.isoformat(), "is_nda": r.is_nda,
            # iv/salt ne sont pas secrets (seule la passphrase, jamais transmise, l'est) :
            # le navigateur en a besoin pour rejouer le dechiffrement AES-GCM apres un
            # rechargement de page, sans quoi seul l'upload initial pourrait dechiffrer.
            "iv_base64": r.iv_base64, "salt_base64": r.salt_base64,
            "engagement_id": r.engagement_id, "org_id": r.org_id,
        }
        for r in rows
    ]


@app.get("/api/v1/vault/download/{file_id}")
def api_vault_download(
    file_id: str,
    db: Session = Depends(get_db),
    user: AuthenticatedUser = Depends(verify_bearer_token),
):
    set_rls_session(db, user.email, user.roles)
    record = db.query(EvidenceDocument).filter(EvidenceDocument.id == file_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Document introuvable.")
    if not user.has_role(*STAFF_ROLES):
        org_id = resolve_tenant_org_id(db, user.email, "CLIENT_RSSI")
        if record.org_id != org_id:
            raise HTTPException(status_code=403, detail="Ce document n'appartient pas a votre organisation.")

    data = download_encrypted_blob(record.s3_object_key)
    write_audit_log(db, record.org_id or "GLOBAL", user.sub, user.email, "VAULT_DOWNLOAD", "evidence_document", record.id, "SUCCESS", {})
    return Response(
        content=data,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{record.encrypted_filename}"'},
    )


class ReviewEvidenceRequest(BaseModel):
    validation_status: str
    reviewer_note: Optional[str] = None

    @field_validator("validation_status")
    @classmethod
    def validate_status(cls, v: str) -> str:
        if v not in ("Validée", "Rejetée", "Proposée"):
            raise ValueError("validation_status invalide")
        return v


@app.patch("/api/v1/vault/{file_id}/review")
def api_review_evidence(
    file_id: str,
    payload: ReviewEvidenceRequest,
    db: Session = Depends(get_db),
    user: AuthenticatedUser = Depends(require_roles(AUDIT_ROLE)),
):
    set_rls_session(db, user.email, user.roles)
    record = db.query(EvidenceDocument).filter(EvidenceDocument.id == file_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Document introuvable.")
    record.validation_status = payload.validation_status
    record.reviewer_note = payload.reviewer_note
    db.commit()

    write_audit_log(db, record.org_id or "GLOBAL", user.sub, user.email, "EVIDENCE_REVIEWED", "evidence_document", record.id, "SUCCESS",
                     {"validation_status": payload.validation_status})
    return {"id": record.id, "validation_status": record.validation_status, "reviewer_note": record.reviewer_note}


# ---------------------------------------------------------------------------
# Verification d'integrite du journal d'audit (Etape 4) : recalcule la chaine SHA-256
# depuis la genese et dit exactement a quelle ligne elle casserait — falsification
# DETECTABLE, jamais "infalsifiable" (regle du concours).
# ---------------------------------------------------------------------------

@app.get("/api/v1/audit/verify-chain")
def api_verify_audit_chain(db: Session = Depends(get_db), user: AuthenticatedUser = Depends(require_roles(*STAFF_ROLES))):
    row = db.execute(text("SELECT * FROM verify_audit_chain()")).first()
    return {
        "valid": row.valid,
        "broken_at_seq_id": row.broken_at_seq_id,
        "total_rows_checked": row.total_rows,
    }


from app.endpoints import ai_rag
app.include_router(ai_rag.router, prefix="/api/v1/ai/rag", tags=["Sovereign AI & RAG"])
