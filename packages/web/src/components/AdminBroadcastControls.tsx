import type { NowPlaying } from "@music-player/shared";
import { Pause, Play, SkipForward, Square } from "lucide-react";
import type { ReactNode } from "react";

interface AdminBroadcastControlsProps {
  song: NowPlaying | null;
  onPauseBroadcast: () => void;
  onResumeBroadcast: () => void;
  onStopBroadcast: () => void;
  onNextSong: () => void;
  isBroadcastControlPending: boolean;
  isSongSwitchPending: boolean;
}

export function AdminBroadcastControls({
  song,
  onPauseBroadcast,
  onResumeBroadcast,
  onStopBroadcast,
  onNextSong,
  isBroadcastControlPending,
  isSongSwitchPending,
}: AdminBroadcastControlsProps): ReactNode {
  const isBroadcastPaused = song?.stream_state === "paused";
  const isPreparing = song?.stream_state === "processing";

  return (
    <div className="fixed bottom-[80px] left-0 right-0 z-50 mx-auto hidden w-fit rounded-xl border border-border bg-surface/95 p-2 backdrop-blur-sm sm:block">
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={isBroadcastPaused ? onResumeBroadcast : onPauseBroadcast}
          disabled={isBroadcastControlPending || isPreparing || !song}
          className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-elevated px-3 py-2 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
          title={isBroadcastPaused ? "Resume broadcast" : "Pause broadcast"}
        >
          {isBroadcastPaused ? <Play size={14} /> : <Pause size={14} />}
          <span>{isBroadcastPaused ? "Resume" : "Pause"}</span>
        </button>
        <button
          type="button"
          onClick={onNextSong}
          disabled={isBroadcastControlPending || isSongSwitchPending || !song}
          className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-surface-elevated px-3 py-2 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
          title="Play next song"
        >
          <SkipForward size={14} />
          <span>Next</span>
        </button>
        <button
          type="button"
          onClick={onStopBroadcast}
          disabled={isBroadcastControlPending || !song}
          className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-red-accent/40 bg-red-accent/10 px-3 py-2 text-xs font-semibold text-red-accent transition-colors hover:bg-red-accent/20 disabled:cursor-not-allowed disabled:opacity-40"
          title="Stop broadcast"
        >
          <Square size={12} />
          <span>Stop</span>
        </button>
      </div>
    </div>
  );
}
