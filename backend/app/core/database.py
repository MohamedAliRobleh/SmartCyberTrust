import os
import uuid
from datetime import datetime, timezone
from sqlalchemy import create_engine, Column, String, Integer, Numeric, DateTime, JSON
from sqlalchemy.orm import declarative_base, sessionmaker

DB_USER = os.getenv("POSTGRES_USER", "ct_admin")
DB_PASS = os.getenv("POSTGRES_PASSWORD", "")
DB_NAME = os.getenv("POSTGRES_DB", "cybertrust_grc")
DB_HOST = os.getenv("POSTGRES_HOST", "postgres")

DATABASE_URL = f"postgresql+psycopg2://{DB_USER}:{DB_PASS}@{DB_HOST}:5432/{DB_NAME}"

engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

class AuditRecord(Base):
    __tablename__ = "ct_audit_records"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    organization = Column(String(255), nullable=False)
    sector = Column(String(100), nullable=False)
    maturity_score = Column(Integer, nullable=False)
    maturity_level = Column(String(100), nullable=False)
    iso27001_alignment = Column(Integer, nullable=False)
    nist_csf_alignment = Column(Integer, nullable=False)
    remediation_plan = Column(JSON, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

class AsmScanRecord(Base):
    __tablename__ = "ct_asm_records"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    target_domain = Column(String(255), nullable=False)
    asm_score = Column(Integer, nullable=False)
    risk_level = Column(String(50), nullable=False)
    details = Column(JSON, nullable=False)
    scanned_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

class VaultFileRecord(Base):
    __tablename__ = "ct_vault_records"
    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    encrypted_filename = Column(String(512), nullable=False)
    s3_object_key = Column(String(512), unique=True, nullable=False)
    sha256_hash = Column(String(64), nullable=False)
    iv_base64 = Column(String(64), nullable=False)
    salt_base64 = Column(String(64), nullable=False)
    classification = Column(String(100), nullable=False)
    size_bytes = Column(Integer, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

def init_db():
    Base.metadata.create_all(bind=engine)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
