import React from "react";

export function CyberTrustLogo({ size = 42 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://w3.org"
      className="shrink-0"
    >
      {/* Bouclier extérieur bleu nuit */}
      <path
        d="M60 8L104 26V58C104 86.5 85.2 106.8 60 114C34.8 106.8 16 86.5 16 58V26L60 8Z"
        fill="#0A192F"
        stroke="#38BDF8"
        strokeWidth="3"
      />
      {/* Moitié gauche cyan / moitié droite émeraude */}
      <path
        d="M60 16L24 31V58C24 81.5 39.5 98.5 60 105V16Z"
        fill="#0284C7"
        fillOpacity="0.85"
      />
      <path
        d="M60 16L96 31V58C96 81.5 80.5 98.5 60 105V16Z"
        fill="#10B981"
        fillOpacity="0.9"
      />
      {/* Pistes de circuit imprimé */}
      <path d="M36 44V54H45" stroke="#0A192F" strokeWidth="3" strokeLinecap="round" />
      <circle cx="36" cy="42" r="3" fill="#0A192F" />
      <path d="M84 44V54H75" stroke="#0A192F" strokeWidth="3" strokeLinecap="round" />
      <circle cx="84" cy="42" r="3" fill="#0A192F" />
      <path d="M32 64H44" stroke="#0A192F" strokeWidth="3" strokeLinecap="round" />
      <circle cx="30" cy="64" r="3" fill="#0A192F" />
      <path d="M88 64H76" stroke="#0A192F" strokeWidth="3" strokeLinecap="round" />
      <circle cx="90" cy="64" r="3" fill="#0A192F" />

      {/* Anse du cadenas */}
      <path
        d="M47 52V42C47 34.8 52.8 29 60 29C67.2 29 73 34.8 73 42V52"
        stroke="#FFFFFF"
        strokeWidth="6"
        strokeLinecap="round"
      />
      {/* Corps du cadenas */}
      <rect x="42" y="50" width="36" height="30" rx="6" fill="#0A192F" stroke="#FFFFFF" strokeWidth="2.5" />
      {/* Monogramme CT */}
      <text
        x="60"
        y="70"
        textAnchor="middle"
        fill="#10B981"
        fontSize="15"
        fontWeight="800"
        fontFamily="system-ui, sans-serif"
        letterSpacing="0.5"
      >
        CT
      </text>
    </svg>
  );
}
