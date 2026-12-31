"use client";

import React, { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { AppNotification } from "@/lib/useNotifications";
import { formatDate } from "@/components/grc/ui";
import { KindIcon } from "./NotificationKindIcon";

export function NotificationBell<T extends AppNotification>({ messages, isUnread, onOpen, onReadAll, footerLabel, onFooter, onDark }: {
  messages: T[];
  isUnread: (m: T) => boolean;
  onOpen: (m: T) => void;
  onReadAll: () => void;
  footerLabel: string;
  onFooter: () => void;
  /** Bouton pose sur un bandeau marine (espace client) plutot que sur une barre claire. */
  onDark?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const count = messages.filter(isUnread).length;
  // Les non lues d'abord : une nouveaute ne doit jamais etre cachee par la limite de cinq lignes.
  const shown = [...messages.filter(isUnread), ...messages.filter((m) => !isUnread(m))].slice(0, 5);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); button.current?.focus(); } };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="sm:relative">
      <button
        ref={button} onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="notifications"
        aria-label={count ? `Notifications, ${count} non lue${count > 1 ? "s" : ""}` : "Notifications, aucune non lue"}
        className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-500 ${
          onDark ? `hover:bg-white/10 hover:text-white ${open ? "bg-white/15 text-white" : ""}`
            : `hover:bg-slate-100 dark:hover:bg-slate-800 ${open ? "bg-slate-100 dark:bg-slate-800" : ""}`
        }`}
      >
        <Bell className="h-5 w-5" aria-hidden />
        {count > 0 && <span aria-hidden className="absolute right-0 top-0 flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1 text-[12px] font-bold tabular-nums text-slate-950">{count > 9 ? "9+" : count}</span>}
      </button>

      {open && (
        <section id="notifications" aria-label="Notifications"
          className="absolute inset-x-4 z-40 mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-[#0F1E38] dark:text-slate-100 sm:inset-x-auto sm:right-0 sm:w-[390px]">
          <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-700">
            <h2 className="text-base font-bold">Notifications</h2>
            {count > 0 && <button onClick={onReadAll} className="text-[13px] font-semibold text-emerald-800 hover:underline dark:text-emerald-300">Tout marquer comme lu</button>}
          </div>
          {shown.length === 0 ? (
            <p className="muted px-5 py-8 text-center text-sm">Aucune notification pour le moment.</p>
          ) : (
            <ul className="max-h-[60vh] divide-y divide-slate-100 dark:divide-slate-700 overflow-y-auto">
              {shown.map((m) => {
                const unread = isUnread(m);
                return (
                  <li key={m.id}>
                    <button onClick={() => { setOpen(false); onOpen(m); }} className={`flex w-full items-start gap-3.5 px-5 py-3.5 text-left hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 dark:hover:bg-slate-800 ${unread ? "bg-amber-50 dark:bg-white/5" : ""}`}>
                      <KindIcon kind={m.kind} />
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm leading-snug ${unread ? "font-bold" : "font-medium text-slate-700 dark:text-slate-300"}`}>{m.title}</span>
                        <span className="muted block truncate text-[13px]">{m.preview}</span>
                        <span className="muted block text-[13px]">{m.dateLabel}{formatDate(m.date)}</span>
                      </span>
                      {unread && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500"><span className="sr-only">Non lue</span></span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <button onClick={() => { setOpen(false); onFooter(); }} className="block w-full border-t border-slate-200 px-5 py-3 text-center text-sm font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">{footerLabel}</button>
        </section>
      )}
    </div>
  );
}
