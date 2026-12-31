import React from "react";
import { Database, Globe, Server, Smartphone, Users } from "lucide-react";
import { Notice, PageHeader } from "./ui";

const SOURCES = [
  { icon: Globe, name: "Portail web", level: "Public" },
  { icon: Users, name: "Données clients et CRM", level: "Confidentiel" },
  { icon: Smartphone, name: "Passerelle Mobile Money", level: "Critique" },
  { icon: Database, name: "Base RH", level: "Critique" },
];

export function DataMapTab() {
  return (
    <>
      <PageHeader title="Cartographie des données" description="Le principe d'isolation : chaque source sensible aboutit à un silo chiffré." />
      <Notice tone="wait">
        <strong>Démonstration.</strong> Ce schéma est fixe et ne décrit aucune organisation réelle. Le registre des traitements connecté aux dossiers est sur la feuille de route.
      </Notice>
      <section className="panel grid items-center gap-6 p-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <ul className="space-y-3">
          {SOURCES.map(({ icon: Icon, name, level }) => (
            <li key={name} className="relative flex items-center gap-3 rounded-md border border-slate-200 px-4 py-3 text-sm dark:border-slate-700 md:after:absolute md:after:-right-6 md:after:top-1/2 md:after:w-6 md:after:border-t-2 md:after:border-dashed md:after:border-emerald-600 md:after:content-['']">
              <Icon className="h-5 w-5 shrink-0 text-slate-500 dark:text-slate-300" aria-hidden />
              <span className="flex-1 font-semibold">{name}</span>
              <span className="muted text-[13px]">{level}</span>
            </li>
          ))}
        </ul>
        <div className="flex h-full min-h-40 flex-col items-center justify-center rounded-md border-2 border-emerald-600 bg-emerald-50 p-6 text-center dark:bg-emerald-950">
          <Server className="h-7 w-7 text-emerald-700 dark:text-emerald-300" aria-hidden />
          <p className="mt-3 font-bold">Silo S3 chiffré</p>
          <p className="muted mt-1 text-sm">AES-256-GCM, séparé par organisation</p>
        </div>
      </section>
    </>
  );
}
