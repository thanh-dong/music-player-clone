import type { ReactNode } from "react";

interface ThumbnailDiskProps {
  thumbnailUrl: string | null;
  title: string;
  spin?: boolean;
  size?: "md" | "lg";
}

const SIZE_CLASS_MAP = {
  md: "h-56 w-56 sm:h-64 sm:w-64",
  lg: "h-60 w-60 sm:h-64 sm:w-64 md:h-72 md:w-72",
} as const;

export function ThumbnailDisk({
  thumbnailUrl,
  title,
  spin = false,
  size = "md",
}: ThumbnailDiskProps): ReactNode {
  return (
    <div className={`relative flex items-center justify-center ${SIZE_CLASS_MAP[size]}`}>
      <div
        className={`absolute inset-0 rounded-full border border-zinc-700/80 bg-[radial-gradient(circle_at_35%_25%,#323232,#111_60%,#020202)] opacity-90 shadow-[0_10px_24px_rgba(0,0,0,0.45)] ${spin ? "animate-[spin_14s_linear_infinite]" : ""}`}
      >
        <div className="absolute inset-[4%] rounded-full bg-[conic-gradient(from_0deg,rgba(255,255,255,0.16),rgba(255,255,255,0.02)_22%,transparent_36%,transparent_72%,rgba(255,255,255,0.08)_88%,rgba(255,255,255,0.16))]" />
        <div className="absolute inset-[10%] rounded-full border border-zinc-700/70" />
        <div className="absolute inset-[23%] rounded-full border border-zinc-700/50" />
        <div className="absolute inset-[38%] rounded-full border border-zinc-700/40" />
        <div className="absolute top-[8%] left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-zinc-200/85 shadow-[0_0_10px_rgba(255,255,255,0.5)]" />
        <div className="absolute top-1/2 left-1/2 h-8 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-zinc-500/60" />
      </div>
      {thumbnailUrl ? (
        <div className="absolute inset-[25%] overflow-hidden rounded-full border border-zinc-700/80 bg-[radial-gradient(circle_at_35%_25%,#3f3f46,#18181b_65%,#09090b)] shadow-inner">
          <img
            src={thumbnailUrl}
            alt={`${title} center`}
            className="h-full w-full scale-135 object-cover"
          />
          <div className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-black/30" />
        </div>
      ) : (
        <div className="absolute inset-[25%] rounded-full border border-zinc-700/80 bg-[radial-gradient(circle_at_35%_25%,#3f3f46,#18181b_65%,#09090b)] shadow-inner">
          <div className="absolute inset-[18%] rounded-full border border-zinc-700/60" />
          <div className="absolute inset-[36%] rounded-full border border-zinc-700/40" />
          <div className="absolute inset-[48%] rounded-full bg-zinc-700/90" />
        </div>
      )}
    </div>
  );
}
