import type { FlagDetail } from "@music-player/shared";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { fetchFlagDetail } from "../../lib/admin.js";

export interface FlaggerListProps {
  songId: number;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function FlaggerList({ songId }: FlaggerListProps): ReactNode {
  const { data: flaggers = [], isLoading } = useQuery({
    queryKey: ["admin-flag-detail", songId],
    queryFn: () => fetchFlagDetail({ data: { song_id: songId } }),
  });

  if (isLoading) {
    return <div className="ml-4 py-2 text-xs text-text-muted sm:ml-24">Loading flaggers...</div>;
  }

  if (flaggers.length === 0) {
    return <div className="ml-4 py-2 text-xs text-text-muted sm:ml-24">No flaggers found.</div>;
  }

  return (
    <div className="ml-4 flex flex-col gap-2 pt-1 pb-2 sm:ml-24">
      {flaggers.map((flagger: FlagDetail) => (
        <div
          key={flagger.user_id}
          className="flex items-start gap-3 rounded-lg bg-surface px-3 py-2"
        >
          {flagger.avatar_url ? (
            <img
              src={flagger.avatar_url}
              alt={flagger.display_name}
              className="h-6 w-6 shrink-0 rounded-full object-cover"
            />
          ) : (
            <div className="h-6 w-6 shrink-0 rounded-full bg-surface-hover" />
          )}
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-text-primary">
                @{flagger.display_name}
              </span>
              <span className="text-xs-plus text-text-muted">
                {formatDateTime(flagger.created_at)}
              </span>
            </div>
            {flagger.reason ? (
              <span className="text-xs text-text-secondary">{flagger.reason}</span>
            ) : (
              <span className="text-xs-plus italic text-text-muted">No reason provided</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
