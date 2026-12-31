import json
import logging
import os
import uuid
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import create_engine, Column, String, Integer, Boolean, DateTime, JSON, ForeignKey, text
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from fastapi import HTTPException

logger = logging.getLogger(__name__)

# Le backend se connecte avec un role applicatif distinct du proprietaire des tables
# (APP_DB_USER, cree par infra/postgres/04_app_role_rls.sh) : la RLS forcee sur les tables
# multi-tenant ne protege rien si l'application se connecte avec le role proprietaire, qui
# la contourne toujours. ct_admin (POSTGRES_USER) ne sert plus qu'aux migrations/init.
DB_USER = os.getenv("APP_DB_USER", os.getenv("POSTGRES_USER", "ct_admin"))
DB_PASS = os.getenv("APP_DB_PASSWORD", os.getenv("POSTGRES_PASSWORD", ""))
DB_NAME = os.getenv("POSTGRES_DB", "cybertrust_grc")
DB_HOST = os.getenv("POSTGRES_HOST", "postgres")

DATABASE_URL = f"postgresql+psycopg2://{DB_USER}:{DB_PASS}@{DB_HOST}:5432/{DB_NAME}"

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
# expire_on_commit=False : sans ca, le PREMIER attribut lu sur un objet APRES db.commit()
# (ex. record.id) declenche un rechargement SELECT dans une NOUVELLE transaction, qui ne
# porte plus les variables de session RLS (set_config(..., is_local=true), reinitialisees
# a chaque fin de transaction) — la ligne qu'on vient soi-meme de creer redevient alors
# invisible a sa propre requete (RLS la filtre) et SQLAlchemy la rapporte comme supprimee.
# Reproduit en conditions reelles sur /api/v1/asm/scan (voir docs/ETAT_REEL.md).
SessionLocal = sessionmaker(autocommit=False, autoflush=False, expire_on_commit=False, bind=engine)
Base = declarative_base()


def _uuid() -> str:
    return str(uuid.uuid4())


class Organization(Base):
    __tablename__ = "organizations"
    id = Column(String(36), primary_key=True, default=_uuid)
    tenant_code = Column(String(50), unique=True, nullable=False)
    name = Column(String(255), nullable=False)
    sector = Column(String(100), nullable=False)
    domain = Column(String(255), unique=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class AppUser(Base):
    __tablename__ = "app_users"
    id = Column(String(36), primary_key=True, default=_uuid)
    org_id = Column(String(36), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True)
    keycloak_sub = Column(String(255), unique=True, nullable=True)
    email = Column(String(255), unique=True, nullable=False)
    full_name = Column(String(255), nullable=True)
    role = Column(String(50), nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class Engagement(Base):
    __tablename__ = "engagements"
    id = Column(String(36), primary_key=True, default=_uuid)
    org_id = Column(String(36), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=False)
    offer_title = Column(String(255), nullable=False)
    offer_price = Column(String(100), nullable=False)
    frameworks = Column(JSON, nullable=False, default=list)
    stage = Column(String(50), nullable=False, default="OFFRE_ENVOYEE")
    nda_signed_by = Column(String(255), nullable=True)
    nda_signed_role = Column(String(255), nullable=True)
    nda_signed_at = Column(DateTime(timezone=True), nullable=True)
    nda_object_key = Column(String(512), nullable=True)
    nda_sha256 = Column(String(64), nullable=True)
    auditor_summary = Column(String, nullable=True)
    auditor_submitted_at = Column(DateTime(timezone=True), nullable=True)
    rssi_decision = Column(String(20), nullable=True)
    rssi_opinion = Column(String, nullable=True)
    rssi_signed_by = Column(String(255), nullable=True)
    rssi_validated_at = Column(DateTime(timezone=True), nullable=True)
    report_signature_sha256 = Column(String(64), nullable=True)
    created_by_email = Column(String(255), nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class EvidenceDocument(Base):
    __tablename__ = "evidence_documents"
    id = Column(String(36), primary_key=True, default=_uuid)
    # NULL = document interne CyberTrust non lie a un client (coffre-fort auditeur) ;
    # aligne sur infra/postgres/01_core_schema.sql, que le modele ORM contredisait.
    org_id = Column(String(36), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True)
    engagement_id = Column(String(36), ForeignKey("engagements.id", ondelete="SET NULL"), nullable=True)
    s3_object_key = Column(String(512), unique=True, nullable=False)
    encrypted_filename = Column(String(512), nullable=False)
    sha256_hash = Column(String(64), nullable=False)
    iv_base64 = Column(String(64), nullable=False)
    salt_base64 = Column(String(64), nullable=False)
    size_bytes = Column(Integer, nullable=False)
    classification = Column(String(100), nullable=False, default="Confidentiel")
    requirement_codes = Column(JSON, nullable=False, default=list)
    is_nda = Column(Boolean, nullable=False, default=False)
    validation_status = Column(String(20), nullable=False, default="Proposée")
    reviewer_note = Column(String, nullable=True)
    uploaded_by_email = Column(String(255), nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class GrcAudit(Base):
    __tablename__ = "grc_audits"
    id = Column(String(36), primary_key=True, default=_uuid)
    org_id = Column(String(36), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True)
    organization_name = Column(String(255), nullable=False)
    sector = Column(String(100), nullable=False)
    maturity_score = Column(Integer, nullable=False)
    maturity_level = Column(String(100), nullable=False)
    iso27001_alignment = Column(Integer, nullable=False)
    nist_csf_alignment = Column(Integer, nullable=False)
    remediation_plan = Column(JSON, nullable=False)
    evaluated_by_email = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class AsmScan(Base):
    __tablename__ = "asm_scans"
    id = Column(String(36), primary_key=True, default=_uuid)
    org_id = Column(String(36), ForeignKey("organizations.id", ondelete="CASCADE"), nullable=True)
    target_domain = Column(String(255), nullable=False)
    asm_score = Column(Integer, nullable=False)
    risk_level = Column(String(50), nullable=False)
    details = Column(JSON, nullable=False)
    scanned_by_email = Column(String(255), nullable=True)
    scanned_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


def init_db():
    # checkfirst=True (par defaut) : ne touche pas aux tables deja creees par les scripts
    # infra/postgres/*.sql (notamment audit_logs et ses triggers). Cree uniquement ce qui
    # manquerait (utile en dev si un script SQL a ete saute).
    Base.metadata.create_all(bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def resolve_tenant_org_id(db: Session, email: str, role: str, requested_org_id: Optional[str] = None) -> Optional[str]:
    """Derive le tenant (org_id) a partir de l'identite VERIFIEE du jeton, jamais d'une
    valeur fournie telle quelle par le client (constat #11). Le personnel interne
    (AUDITOR/SUPER_ADMIN) peut cibler n'importe quel org_id qu'il fournit explicitement ;
    un compte client (CLIENT_RSSI/CLIENT_VIEWER) est toujours restreint a l'org associee
    a son propre compte en base, quoi qu'il envoie dans la requete."""
    if role in ("AUDITOR", "SUPER_ADMIN"):
        return requested_org_id

    user = db.query(AppUser).filter(AppUser.email == email).first()
    if not user or not user.org_id:
        raise HTTPException(status_code=403, detail="Aucun dossier client associe a ce compte.")
    return user.org_id


def set_rls_session(db: Session, email: str, roles: list[str]) -> None:
    """Positionne, pour la transaction en cours, les variables Postgres lues par les
    politiques RLS declarees dans infra/postgres/01_core_schema.sql (defense en profondeur,
    en plus — pas a la place — du filtre applicatif explicite de chaque requete).
    set_config(..., is_local=true) = equivalent parametrable de SET LOCAL : la valeur
    retombe automatiquement a la fin de la transaction, jamais ne fuite vers une requete
    suivante qui reutiliserait la meme connexion du pool."""
    is_staff = any(r in ("AUDITOR", "SUPER_ADMIN") for r in roles)
    db.execute(text("SELECT set_config('app.is_staff', :v, true)"), {"v": "true" if is_staff else "false"})
    org_id = "" if is_staff else str(resolve_tenant_org_id(db, email, "CLIENT_RSSI") or "")
    db.execute(text("SELECT set_config('app.current_org_id', :v, true)"), {"v": org_id})


def write_audit_log(
    db: Session,
    tenant_id: str,
    actor_sub: str,
    actor_email: str,
    action: str,
    resource_type: str,
    resource_id: str,
    outcome: str,
    metadata: Optional[dict] = None,
):
    """Insere dans audit_logs (table append-only, trigger SQL calcule prev_hash/entry_hash).
    Echoue sans bloquer l'action metier : l'audit est best-effort au niveau applicatif pour
    le lot 1 (le vrai verrou d'integrite est le trigger Postgres + la chaine SHA-256)."""
    try:
        db.execute(
            text(
                """
                INSERT INTO audit_logs (tenant_id, actor_sub, actor_email, action, resource_type, resource_id, outcome, metadata)
                VALUES (:tenant_id, :actor_sub, :actor_email, :action, :resource_type, :resource_id, :outcome, CAST(:metadata AS jsonb))
                """
            ),
            {
                "tenant_id": tenant_id or "GLOBAL",
                "actor_sub": actor_sub,
                "actor_email": actor_email,
                "action": action,
                "resource_type": resource_type,
                "resource_id": resource_id,
                "outcome": outcome,
                "metadata": json.dumps(metadata or {}),
            },
        )
        db.commit()
    except Exception:
        logger.exception("Echec d'ecriture du journal d'audit (%s)", action)
        # Detacher avant rollback : il expire les objets, dont la relecture serait bloquee par la RLS.
        db.expunge_all()
        db.rollback()
