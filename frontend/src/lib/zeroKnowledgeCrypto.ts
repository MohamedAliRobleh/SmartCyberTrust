import { AuthFetch, readApiError } from "./apiClient";

export interface EncryptedVaultItem {
  id: string;
  encrypted_filename: string;
  size_bytes: number;
  sha256_hash: string;
  iv_base64: string;
  salt_base64: string;
  classification: string;
  requirement_codes: string[];
  validation_status: string;
  is_nda: boolean;
  engagement_id: string | null;
  org_id: string | null;
  created_at: string;
}

function bufferToBase64(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBuffer(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bufferToHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function computeTextSha256(text: string): Promise<string> {
  const digest = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return bufferToHex(digest);
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const baseKey = await window.crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return window.crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: 150000, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/** Chiffre le fichier localement (AES-256-GCM, passphrase saisie par l'utilisateur,
 * jamais envoyee ni conservee) puis depose UNIQUEMENT le blob chiffre vers le backend
 * (constat #7/#8 : avant, la phrase etait en dur et rien n'etait vraiment chiffre). */
export async function encryptAndUploadZeroKnowledge(
  file: File | Blob,
  filename: string,
  passphrase: string,
  classification: string,
  authFetch: AuthFetch,
  extra: { engagementId?: string | null; requirementCodes?: string[]; isNda?: boolean; orgId?: string | null } = {}
): Promise<EncryptedVaultItem> {
  const plainBuffer = await file.arrayBuffer();
  const sha256Hash = bufferToHex(await window.crypto.subtle.digest("SHA-256", plainBuffer));

  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const encryptedBuffer = await window.crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, plainBuffer);

  const encryptedName = `${filename}.enc`;
  const cipherBlob = new Blob([encryptedBuffer], { type: "application/octet-stream" });

  const formData = new FormData();
  formData.append("file", cipherBlob, encryptedName);
  formData.append("encrypted_filename", encryptedName);
  formData.append("sha256_hash", sha256Hash);
  formData.append("iv_base64", bufferToBase64(iv));
  formData.append("salt_base64", bufferToBase64(salt));
  formData.append("classification", classification);
  if (extra.engagementId) formData.append("engagement_id", extra.engagementId);
  if (extra.requirementCodes && extra.requirementCodes.length > 0) {
    formData.append("requirement_codes", extra.requirementCodes.join(","));
  }
  if (extra.isNda) formData.append("is_nda", "true");
  if (extra.orgId) formData.append("org_id", extra.orgId);

  const res = await authFetch("/api/v1/vault/upload", { method: "POST", body: formData });
  if (!res.ok) throw new Error(await readApiError(res, "Échec de l'envoi vers le coffre-fort S3."));
  return await res.json();
}

export class WrongPassphraseError extends Error {}

/** Telecharge le blob chiffre puis le dechiffre LOCALEMENT avec la passphrase saisie par
 * l'utilisateur (jamais transmise au serveur) ; verifie en plus que le SHA-256 du contenu
 * dechiffre correspond exactement a celui calcule au depot (falsification detectable). */
export async function downloadAndDecryptVaultFile(
  doc: { id: string; name: string; sha256_hash: string; iv_base64: string; salt_base64: string },
  passphrase: string,
  authFetch: AuthFetch
): Promise<void> {
  const res = await authFetch(`/api/v1/vault/download/${doc.id}`);
  if (!res.ok) throw new Error(await readApiError(res, "Échec du téléchargement depuis le coffre-fort."));
  const cipherBuffer = await res.arrayBuffer();

  const salt = base64ToBuffer(doc.salt_base64);
  const iv = base64ToBuffer(doc.iv_base64);
  const key = await deriveKey(passphrase, salt);

  let plainBuffer: ArrayBuffer;
  try {
    plainBuffer = await window.crypto.subtle.decrypt({ name: "AES-GCM", iv: iv as BufferSource }, key, cipherBuffer);
  } catch {
    throw new WrongPassphraseError("Phrase secrète incorrecte : le déchiffrement AES-256-GCM a échoué.");
  }

  const actualHash = bufferToHex(await window.crypto.subtle.digest("SHA-256", plainBuffer));
  if (actualHash !== doc.sha256_hash) {
    throw new Error("Intégrité invalide : l'empreinte SHA-256 déchiffrée ne correspond pas à celle déposée (falsification détectable).");
  }

  const cleanName = doc.name.replace(/\.enc$/i, "");
  const blob = new Blob([plainBuffer]);
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = cleanName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}
