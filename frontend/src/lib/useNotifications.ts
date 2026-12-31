import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export type NotificationKind = "offer" | "signed" | "submitted" | "report" | "accepted" | "refused" | "evidence";

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  preview: string;
  /** Sert au tri. dateLabel dit ce que la date represente vraiment. */
  date: string;
  dateLabel: "" | "Document déposé le ";
  /** Simple trace d'une action de l'utilisateur lui-meme : jamais comptee comme nouveaute. */
  silent?: boolean;
}

// Etat "lu" conserve dans ce navigateur seulement (aucune donnee du dossier, juste des identifiants).
const storageKey = (email: string) => `ct_inbox_read:${email}`;

function loadRead(email: string): string[] {
  try {
    const value = JSON.parse(window.localStorage.getItem(storageKey(email)) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function saveRead(email: string, ids: string[]) {
  try {
    window.localStorage.setItem(storageKey(email), JSON.stringify(ids));
  } catch {
    // Stockage indisponible (navigation privee stricte) : les messages redeviendront non lus.
  }
}

/** Compteur de non lus, alerte a l'arrivee d'une nouveaute et recherche periodique.
 * ready = les donnees ont ete chargees avec succes au moins une fois. */
export function useNotifications<T extends AppNotification>({ email, messages, ready, refresh, pageTitle }: {
  email: string;
  messages: T[];
  ready: boolean;
  refresh: () => void;
  pageTitle: string;
}) {
  const [readIds, setReadIds] = useState<string[]>([]);
  const [arrival, setArrival] = useState<T | null>(null);
  const knownIds = useRef<Set<string> | null>(null);
  const lastActivity = useRef(Date.now());

  useEffect(() => { if (email) setReadIds(loadRead(email)); }, [email]);

  // Cherche les nouveautes chaque minute, onglet visible et personne active seulement : sinon ces
  // appels prolongeraient la session d'un poste laisse sans surveillance.
  useEffect(() => {
    if (!ready) return;
    const touch = () => { lastActivity.current = Date.now(); };
    const tick = () => { if (!document.hidden && Date.now() - lastActivity.current < 10 * 60_000) refresh(); };
    const onVisible = () => { if (!document.hidden) { touch(); refresh(); } };
    const timer = window.setInterval(tick, 60_000);
    window.addEventListener("pointerdown", touch);
    window.addEventListener("keydown", touch);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pointerdown", touch);
      window.removeEventListener("keydown", touch);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [ready, refresh]);

  const isUnread = useCallback((m: T) => !m.silent && !readIds.includes(m.id), [readIds]);
  const unread = useMemo(() => messages.filter(isUnread), [messages, isUnread]);

  useEffect(() => {
    if (!ready) return;
    const known = knownIds.current;
    knownIds.current = new Set(messages.map((m) => m.id));
    const fresh = known && messages.find((m) => !m.silent && !known.has(m.id));
    if (fresh) setArrival(fresh);
  }, [messages, ready]);

  useEffect(() => {
    if (ready) document.title = unread.length ? `(${unread.length}) ${pageTitle}` : pageTitle;
  }, [ready, unread.length, pageTitle]);

  const markRead = (ids: string[]) => {
    const next = Array.from(new Set([...readIds, ...ids]));
    setReadIds(next);
    saveRead(email, next);
    if (arrival && ids.includes(arrival.id)) setArrival(null);
  };

  return { isUnread, unread, markRead, arrival, dismissArrival: () => setArrival(null) };
}
