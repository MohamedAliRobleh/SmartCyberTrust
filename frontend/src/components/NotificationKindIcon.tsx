import React from "react";
import { Award, CheckCircle2, FileCheck2, FileSignature, FileX2, Hourglass } from "lucide-react";
import { NotificationKind } from "@/lib/useNotifications";

const ICONS: Record<NotificationKind, [React.ElementType, string]> = {
  offer: [FileSignature, "bg-amber-400 text-slate-950"],
  evidence: [FileCheck2, "bg-amber-400 text-slate-950"],
  signed: [CheckCircle2, "bg-emerald-700 text-white"],
  submitted: [Hourglass, "bg-[#1F4E79] text-white"],
  report: [Award, "bg-emerald-700 text-white"],
  accepted: [CheckCircle2, "bg-emerald-700 text-white"],
  refused: [FileX2, "bg-[#8A3B3B] text-white"],
};

export function KindIcon({ kind, large }: { kind: NotificationKind; large?: boolean }) {
  const [Icon, color] = ICONS[kind];
  return <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-full ${color} ${large ? "h-14 w-14" : "h-10 w-10"}`}><Icon className={large ? "h-6 w-6" : "h-5 w-5"} /></span>;
}
