import React from "react";

export function FileTypeIcon({ filename }: { filename: string }) {
  const lower = filename.toLowerCase();
  let label = "DOC";
  let bg = "bg-blue-50 border-blue-200 text-blue-700";

  if (lower.includes(".pdf")) {
    label = "PDF";
    bg = "bg-red-50 border-red-200 text-red-600";
  } else if (lower.includes(".xls")) {
    label = "XLS";
    bg = "bg-emerald-50 border-emerald-200 text-emerald-700";
  } else if (lower.includes(".json")) {
    label = "JSON";
    bg = "bg-purple-50 border-purple-200 text-purple-700";
  }

  return (
    <div className={`w-8 h-9 rounded-md border flex flex-col items-center justify-center shrink-0 font-extrabold text-[9px] tracking-tighter ${bg}`}>
      <span>{label}</span>
    </div>
  );
}
