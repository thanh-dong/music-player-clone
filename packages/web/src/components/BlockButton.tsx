import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Ban } from "lucide-react";
import type { ReactNode } from "react";
import { blockSong } from "../lib/blacklist.js";

interface BlockButtonProps {
  youtubeId: string;
  title: string;
  isAdmin: boolean;
}

export function BlockButton({ youtubeId, title, isAdmin }: BlockButtonProps): ReactNode {
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: () => blockSong({ data: { youtube_id: youtubeId, title } }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["playlist-today"] });
      queryClient.invalidateQueries({ queryKey: ["songs-today"] });
    },
  });

  if (!isAdmin) return null;

  return (
    <button
      type="button"
      onClick={() => mutation.mutate()}
      disabled={mutation.isPending}
      aria-label={`Block ${title}`}
      className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-orange-accent transition-colors hover:bg-orange-accent/10 disabled:opacity-50"
    >
      <Ban size={14} />
    </button>
  );
}
