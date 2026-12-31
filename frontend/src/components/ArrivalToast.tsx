"use client";

import React from "react";
import { Bell, X } from "lucide-react";
import { AppNotification } from "@/lib/useNotifications";

export function ArrivalToast({ message, onOpen, onClose }: { message: AppNotification; onOpen: () => void; onClose: () => void }) {
  return (
    <div role="status" className="fixed bottom-5 right-5 z-30 flex w-[min(380px,calc(100vw-2.5rem))] items-center gap-4 rounded-xl bg-[#0A192F] p-4 text-white shadow-2xl dark:border dark:border-slate-700">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-400 text-slate-950"><Bell className="h-5 w-5" aria-hidden /></span>
      <span className="min-w-0 flex-1"><span className="block font-bold">{message.title}</span><span className="block truncate text-sm text-slate-300">{message.preview}</span></span>
      <button onClick={onOpen} className="rounded-md bg-white px-3 py-1.5 text-sm font-bold text-[#0A192F] hover:bg-emerald-50">Ouvrir</button>
      <button onClick={onClose} aria-label="Fermer la notification" className="text-slate-300 hover:text-white"><X className="h-5 w-5" /></button>
    </div>
  );
}
