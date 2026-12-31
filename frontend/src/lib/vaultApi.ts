import { AuthFetch, readApiError } from "./apiClient";

export type ValidationStatus = "Proposée" | "Validée" | "Rejetée";

/** Reflete exactement api_vault_list() cote backend : iv_base64/salt_base64 sont renvoyes
 * (non secrets) pour permettre un dechiffrement AES-GCM reel dans le navigateur apres
 * rechargement de page — jamais la passphrase, qui elle n'est ni stockee ni transmise. */
export interface VaultDocument {
  id: string;
  name: string;
  sha256_hash: string;
  size_bytes: number;
  classification: string;
  requirement_codes: string[];
  validation_status: ValidationStatus;
  reviewer_note: string | null;
  uploaded_by_email: string;
  created_at: string;
  is_nda: boolean;
  iv_base64: string;
  salt_base64: string;
  engagement_id: string | null;
  org_id: string | null;
}

async function unwrap<T>(res: Response, fallback: string): Promise<T> {
  if (!res.ok) throw new Error(await readApiError(res, fallback));
  return res.json();
}

export async function listVaultDocuments(authFetch: AuthFetch, engagementId?: string): Promise<VaultDocument[]> {
  const qs = engagementId ? `?engagement_id=${encodeURIComponent(engagementId)}` : "";
  const res = await authFetch(`/api/v1/vault/list${qs}`);
  return unwrap(res, "Impossible de charger le coffre-fort.");
}

export async function reviewEvidence(
  authFetch: AuthFetch,
  fileId: string,
  validationStatus: ValidationStatus,
  reviewerNote?: string
): Promise<{ id: string; validation_status: ValidationStatus; reviewer_note: string | null }> {
  const res = await authFetch(`/api/v1/vault/${fileId}/review`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ validation_status: validationStatus, reviewer_note: reviewerNote }),
  });
  return unwrap(res, "Échec de la revue de la preuve.");
}
