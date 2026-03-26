import type { UserPlaylist } from "@music-player/shared";
import { PLAYLIST_NAME_MAX_LENGTH } from "@music-player/shared";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ListMusic, Pencil, Plus, Trash2 } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useState } from "react";
import { ModalOverlay } from "../../components/ModalOverlay.js";
import { MutationErrorBanner } from "../../components/MutationErrorBanner.js";
import { PageWrapper } from "../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../components/RouteErrorFallback.js";
import {
  createUserPlaylist,
  deleteUserPlaylist,
  listUserPlaylists,
  renameUserPlaylist,
} from "../../lib/user-playlists.js";
import { PagePending } from "../_app.js";

export const Route = createFileRoute("/_app/playlists")({
  errorComponent: RouteErrorFallback,
  pendingComponent: PagePending,
  loader: () => listUserPlaylists(),
  component: PlaylistsPage,
});

const PLAYLISTS_QUERY_KEY = ["user-playlists"];

function PlaylistsPage(): ReactNode {
  const queryClient = useQueryClient();
  const { data: playlists } = useSuspenseQuery({
    queryKey: PLAYLISTS_QUERY_KEY,
    queryFn: () => listUserPlaylists(),
  });

  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [renameTarget, setRenameTarget] = useState<UserPlaylist | null>(null);
  const [renameName, setRenameName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<UserPlaylist | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: (name: string) => createUserPlaylist({ data: { name } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PLAYLISTS_QUERY_KEY });
      setShowCreate(false);
      setNewName("");
    },
    onError: (err) => setErrorMessage(err instanceof Error ? err.message : String(err)),
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) =>
      renameUserPlaylist({ data: { playlist_id: id, name } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PLAYLISTS_QUERY_KEY });
      setRenameTarget(null);
    },
    onError: (err) => setErrorMessage(err instanceof Error ? err.message : String(err)),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteUserPlaylist({ data: { playlist_id: id } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: PLAYLISTS_QUERY_KEY });
      setDeleteTarget(null);
    },
    onError: (err) => setErrorMessage(err instanceof Error ? err.message : String(err)),
  });

  function handleCreate(e: FormEvent): void {
    e.preventDefault();
    if (!newName.trim()) return;
    createMutation.mutate(newName.trim());
  }

  function handleRename(e: FormEvent): void {
    e.preventDefault();
    if (!renameTarget || !renameName.trim()) return;
    renameMutation.mutate({ id: renameTarget.id, name: renameName.trim() });
  }

  return (
    <PageWrapper title="Playlists">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-semibold text-text-primary">My Playlists</h1>
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-2 rounded-lg bg-accent-primary px-4 py-2 text-sm font-medium text-white hover:bg-accent-primary/90 transition-colors"
        >
          <Plus size={16} />
          New Playlist
        </button>
      </div>

      <MutationErrorBanner message={errorMessage} onDismiss={() => setErrorMessage(null)} />

      {playlists.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-text-muted gap-3">
          <ListMusic size={40} className="opacity-30" />
          <p className="text-sm">No playlists yet. Create one to get started.</p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
          {playlists.map((playlist) => (
            <PlaylistCard
              key={playlist.id}
              playlist={playlist}
              onRename={() => {
                setRenameTarget(playlist);
                setRenameName(playlist.name);
              }}
              onDelete={() => setDeleteTarget(playlist)}
            />
          ))}
        </div>
      )}

      {showCreate && (
        <ModalOverlay onClose={() => setShowCreate(false)}>
          <div className="w-full max-w-sm rounded-xl bg-surface p-6 shadow-xl">
            <h2 className="mb-4 text-lg font-semibold text-text-primary">New Playlist</h2>
            <form onSubmit={handleCreate} className="flex flex-col gap-3">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={PLAYLIST_NAME_MAX_LENGTH}
                placeholder="Playlist name"
                className="w-full rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-accent-primary"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg px-4 py-2 text-sm text-text-secondary hover:bg-surface-hover"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newName.trim() || createMutation.isPending}
                  className="rounded-lg bg-accent-primary px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  {createMutation.isPending ? "Creating…" : "Create"}
                </button>
              </div>
            </form>
          </div>
        </ModalOverlay>
      )}

      {renameTarget && (
        <ModalOverlay onClose={() => setRenameTarget(null)}>
          <div className="w-full max-w-sm rounded-xl bg-surface p-6 shadow-xl">
            <h2 className="mb-4 text-lg font-semibold text-text-primary">Rename Playlist</h2>
            <form onSubmit={handleRename} className="flex flex-col gap-3">
              <input
                type="text"
                value={renameName}
                onChange={(e) => setRenameName(e.target.value)}
                maxLength={PLAYLIST_NAME_MAX_LENGTH}
                className="w-full rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-primary"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRenameTarget(null)}
                  className="rounded-lg px-4 py-2 text-sm text-text-secondary hover:bg-surface-hover"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!renameName.trim() || renameMutation.isPending}
                  className="rounded-lg bg-accent-primary px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  {renameMutation.isPending ? "Saving…" : "Save"}
                </button>
              </div>
            </form>
          </div>
        </ModalOverlay>
      )}

      {deleteTarget && (
        <ModalOverlay onClose={() => setDeleteTarget(null)}>
          <div className="w-full max-w-sm rounded-xl bg-surface p-6 shadow-xl">
            <h2 className="mb-2 text-lg font-semibold text-text-primary">Delete Playlist?</h2>
            <p className="mb-4 text-sm text-text-secondary">
              "{deleteTarget.name}" and all its songs will be deleted. This cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg px-4 py-2 text-sm text-text-secondary hover:bg-surface-hover"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
                className="rounded-lg bg-red-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 hover:bg-red-600"
              >
                {deleteMutation.isPending ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </ModalOverlay>
      )}
    </PageWrapper>
  );
}

interface PlaylistCardProps {
  playlist: UserPlaylist;
  onRename: () => void;
  onDelete: () => void;
}

function PlaylistCard({ playlist, onRename, onDelete }: PlaylistCardProps): ReactNode {
  return (
    <Link
      to="/playlists/$playlistId"
      params={{ playlistId: String(playlist.id) }}
      className="group relative flex flex-col rounded-xl border border-border bg-surface overflow-hidden hover:border-accent-primary transition-colors"
    >
      <div className="aspect-square w-full bg-surface-elevated flex items-center justify-center">
        {playlist.cover_thumbnail_url ? (
          <img
            src={playlist.cover_thumbnail_url}
            alt={playlist.name}
            className="h-full w-full object-cover"
          />
        ) : (
          <ListMusic size={32} className="text-text-muted opacity-40" />
        )}
      </div>
      <div className="p-3">
        <p className="truncate text-sm font-medium text-text-primary">{playlist.name}</p>
        <p className="text-xs text-text-muted mt-0.5">{playlist.song_count} songs</p>
      </div>
      <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            onRename();
          }}
          className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface/90 text-text-secondary hover:text-text-primary"
          title="Rename"
        >
          <Pencil size={13} />
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            onDelete();
          }}
          className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface/90 text-text-secondary hover:text-red-400"
          title="Delete"
        >
          <Trash2 size={13} />
        </button>
      </div>
    </Link>
  );
}
