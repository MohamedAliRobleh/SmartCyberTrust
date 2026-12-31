import io
import os
from minio import Minio

S3_ENDPOINT = os.getenv("S3_ENDPOINT", "s3_vault:9000")
S3_ACCESS_KEY = os.getenv("MINIO_ROOT_USER", "ct_minio_admin")
S3_SECRET_KEY = os.getenv("MINIO_ROOT_PASSWORD", "")
BUCKET_NAME = os.getenv("MINIO_BUCKET_VAULT", "ct-zero-knowledge-vault")

def get_s3_client() -> Minio:
    client = Minio(
        S3_ENDPOINT,
        access_key=S3_ACCESS_KEY,
        secret_key=S3_SECRET_KEY,
        secure=False,
    )
    if not client.bucket_exists(BUCKET_NAME):
        client.make_bucket(BUCKET_NAME)
    return client

def upload_encrypted_blob(object_key: str, data: bytes) -> str:
    client = get_s3_client()
    client.put_object(
        BUCKET_NAME,
        object_key,
        io.BytesIO(data),
        length=len(data),
        content_type="application/octet-stream",
    )
    return object_key

def download_encrypted_blob(object_key: str) -> bytes:
    client = get_s3_client()
    response = client.get_object(BUCKET_NAME, object_key)
    try:
        return response.read()
    finally:
        response.close()
        response.release_conn()
