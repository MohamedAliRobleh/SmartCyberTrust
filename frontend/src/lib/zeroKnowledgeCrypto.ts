export interface EncryptedVaultItem {
  id: string;
  encrypted_filename: string;
  size_bytes: number;
  sha256_hash: string;
  iv_base64: string;
  salt_base64: string;
  classification: string;
  created_at: string;
}

function bufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function bufferToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await window.crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return window.crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 150000, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptAndUploadZeroKnowledge(
  file: File,
  passphrase: string,
  classification: string,
  apiUrl: string
): Promise<EncryptedVaultItem> {
  const plainBuffer = await file.arrayBuffer();
  const hashBuffer = await window.crypto.subtle.digest("SHA-256", plainBuffer);
  const sha256Hash = bufferToHex(hashBuffer);

  const salt = new Uint8Array(new ArrayBuffer(16));
  window.crypto.getRandomValues(salt);

  const iv = new Uint8Array(new ArrayBuffer(12));
  window.crypto.getRandomValues(iv);

  const key = await deriveKey(passphrase, salt);
  const encryptedBuffer = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    plainBuffer
  );

  const encryptedName = `${file.name}.enc`;
  const cipherBlob = new Blob([encryptedBuffer], { type: "application/octet-stream" });

  const formData = new FormData();
  formData.append("file", cipherBlob, encryptedName);
  formData.append("encrypted_filename", encryptedName);
  formData.append("sha256_hash", sha256Hash);
  formData.append("iv_base64", bufferToBase64(iv));
  formData.append("salt_base64", bufferToBase64(salt));
  formData.append("classification", classification);

  const res = await fetch(`${apiUrl}/api/v1/vault/upload`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) {
    throw new Error("Échec de l'envoi vers le coffre-fort S3.");
  }

  return await res.json();
}
