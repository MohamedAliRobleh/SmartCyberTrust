import React from "react";
import { Download, Upload } from "lucide-react";
import { FileTypeIcon } from "@/components/FileTypeIcon";
import { Engagement } from "@/lib/engagementsApi";
import { VaultDocument } from "@/lib/vaultApi";
import { EmptyState, PageHeader, PanelHeader, Tag, formatDate } from "./ui";

export function VaultTab({ engagement, docs, onUpload, onDownload }: {
  engagement: Engagement | null;
  docs: VaultDocument[];
  onUpload: () => void;
  onDownload: (doc: VaultDocument) => void;
}) {
  const upload = <button className="btn btn-primary" onClick={onUpload}><Upload className="h-4 w-4" aria-hidden />Chiffrer &amp; Déposer</button>;
  return (
    <>
      <PageHeader
        title="Coffre-fort"
        description="Les fichiers sont chiffrés dans ce navigateur (AES-256-GCM) avant l'envoi. Le serveur ne reçoit jamais la phrase secrète."
        actions={docs.length > 0 && upload}
      />
      <section className="panel overflow-hidden">
        <PanelHeader title="Documents chiffrés" description={engagement ? `Les dépôts sont rattachés à ${engagement.company_name}.` : "Tous les dossiers. Les dépôts faits ici restent internes à CyberTrust."} />
        {docs.length === 0 ? (
          <EmptyState title="Le coffre est vide" action={upload}>Choisissez un fichier, puis une phrase secrète d&apos;au moins 8 caractères.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead><tr><th>Document</th><th>Empreinte SHA-256</th><th>Classification</th><th>Déposé</th><th><span className="sr-only">Action</span></th></tr></thead>
              <tbody>
                {docs.map((d) => (
                  <tr key={d.id}>
                    <td><div className="flex items-center gap-3"><FileTypeIcon filename={d.name} /><div><p className="font-semibold">{d.name}</p><p className="muted text-[13px]">{Math.max(1, Math.round(d.size_bytes / 1024))} Ko</p></div></div></td>
                    <td><code className="block max-w-[260px] break-all">{d.sha256_hash}</code></td>
                    <td><Tag>{d.classification}</Tag></td>
                    <td><p>{formatDate(d.created_at)}</p><p className="muted text-[13px]">{d.uploaded_by_email}</p></td>
                    <td className="text-right"><button className="btn btn-secondary btn-sm whitespace-nowrap" onClick={() => onDownload(d)}><Download className="h-4 w-4" aria-hidden />Déchiffrer</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
