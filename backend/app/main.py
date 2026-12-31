import re
import uuid
from fastapi import FastAPI, HTTPException, Depends, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel, field_validator
from sqlalchemy.orm import Session

from app.core.database import init_db, get_db, AuditRecord, AsmScanRecord, VaultFileRecord
from app.services.asm_scanner import run_full_asm_scan
from app.services.grc_engine import GRCAuditInput, evaluate_grc_maturity
from app.services.vault_storage import upload_encrypted_blob, download_encrypted_blob
from app.services.pdf_report import build_executive_pdf

app = FastAPI(
    title="CyberTrust GRC API",
    description="API Souveraine d'Audit GRC, ASM et Protection des Données — CyberTrust - CT inc",
    version="1.2.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:8080"],
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

@app.on_event("startup")
def on_startup():
    init_db()

class DomainScanRequest(BaseModel):
    domain: str

    @field_validator("domain")
    @classmethod
    def validate_domain(cls, v: str) -> str:
        clean = v.replace("https://", "").replace("http://", "").split("/")[0].strip().lower()
        if not re.match(r"^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,10}$", clean):
            raise ValueError("Nom de domaine invalide.")
        return clean

@app.get("/health")
def health_check():
    return {"status": "healthy", "company": "CyberTrust - CT inc", "persistence": "PostgreSQL + S3"}

@app.post("/api/v1/grc/evaluate")
def api_evaluate_grc(payload: GRCAuditInput, db: Session = Depends(get_db)):
    result = evaluate_grc_maturity(payload)
    record = AuditRecord(
        organization=result["organization"],
        sector=result["sector"],
        maturity_score=result["maturity_score"],
        maturity_level=result["maturity_level"],
        iso27001_alignment=result["iso27001_alignment"],
        nist_csf_alignment=result["nist_csf_alignment"],
        remediation_plan=result["remediation_plan"],
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    result["id"] = record.id
    return result

@app.post("/api/v1/grc/report/pdf")
def api_export_grc_pdf(payload: GRCAuditInput):
    result = evaluate_grc_maturity(payload)
    result["id"] = str(uuid.uuid4())
    pdf_bytes = build_executive_pdf(result)
    safe_org = re.sub(r"[^a-zA-Z0-9_-]", "_", payload.organization_name)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="Rapport_Audit_CyberTrust_{safe_org}.pdf"'},
    )

@app.get("/api/v1/grc/history")
def api_grc_history(db: Session = Depends(get_db)):
    return db.query(AuditRecord).order_by(AuditRecord.created_at.desc()).limit(10).all()

@app.post("/api/v1/asm/scan")
def api_scan_domain(payload: DomainScanRequest, db: Session = Depends(get_db)):
    try:
        result = run_full_asm_scan(payload.domain)
        record = AsmScanRecord(
            target_domain=result["target_domain"],
            asm_score=result["asm_score"],
            risk_level=result["risk_level"],
            details=result,
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        result["id"] = record.id
        return result
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Erreur lors du scan ASM: {str(exc)}")

@app.get("/api/v1/asm/history")
def api_asm_history(db: Session = Depends(get_db)):
    return db.query(AsmScanRecord).order_by(AsmScanRecord.scanned_at.desc()).limit(10).all()

@app.post("/api/v1/vault/upload")
async def api_vault_upload(
    file: UploadFile = File(...),
    encrypted_filename: str = Form(...),
    sha256_hash: str = Form(...),
    iv_base64: str = Form(...),
    salt_base64: str = Form(...),
    classification: str = Form("Strictement Confidentiel"),
    db: Session = Depends(get_db),
):
    cipher_bytes = await file.read()
    object_key = f"{uuid.uuid4()}_{encrypted_filename}"
    upload_encrypted_blob(object_key, cipher_bytes)

    record = VaultFileRecord(
        encrypted_filename=encrypted_filename,
        s3_object_key=object_key,
        sha256_hash=sha256_hash,
        iv_base64=iv_base64,
        salt_base64=salt_base64,
        classification=classification,
        size_bytes=len(cipher_bytes),
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    return record

@app.get("/api/v1/vault/list")
def api_vault_list(db: Session = Depends(get_db)):
    return db.query(VaultFileRecord).order_by(VaultFileRecord.created_at.desc()).limit(25).all()

@app.get("/api/v1/vault/download/{file_id}")
def api_vault_download(file_id: str, db: Session = Depends(get_db)):
    record = db.query(VaultFileRecord).filter(VaultFileRecord.id == file_id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Document introuvable.")
    data = download_encrypted_blob(record.s3_object_key)
    return Response(
        content=data,
        media_type="application/octet-stream",
        headers={"Content-Disposition": f'attachment; filename="{record.encrypted_filename}"'},
    )

from app.endpoints import ai_rag
app.include_router(ai_rag.router, prefix="/api/v1/ai/rag", tags=["Sovereign AI & RAG"])
