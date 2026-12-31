import React from "react";

// Teintes sourdes, toutes lisibles avec du texte blanc ; la couleur depend du nom, donc reste stable.
const COLORS = ["#0B6B52", "#1F4E79", "#6B4A1E", "#5A3D73", "#8A3B3B", "#2F5D62"];

export function initials(name: string): string {
  const words = name.split(/[\s\-_.&'’]+/).filter(Boolean);
  if (!words.length) return "";
  return (words.length === 1 ? words[0].slice(0, 2) : words[0][0] + words[1][0]).toUpperCase();
}

export function Avatar({ name, size = 40, children }: { name: string; size?: number; children?: React.ReactNode }) {
  const hash = Array.from(name).reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 select-none items-center justify-center rounded-full font-bold text-white"
      style={{ width: size, height: size, fontSize: size * 0.36, background: COLORS[hash % COLORS.length] }}
    >
      {initials(name) || children}
    </span>
  );
}
