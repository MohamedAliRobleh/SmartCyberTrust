import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CyberTrust inc — Portail Souverain GRC & Protection des Données",
  description: "Plateforme Souveraine d'Audit GRC, ASM et Coffre-Fort Chiffré — CyberTrust inc",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className="antialiased selection:bg-emerald-500/20 selection:text-emerald-900">
        {children}
      </body>
    </html>
  );
}
