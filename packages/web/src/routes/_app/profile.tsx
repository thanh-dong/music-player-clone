import {
  ALIAS_MAX_LENGTH,
  ALIAS_MIN_LENGTH,
  AVATAR_STYLES,
  DICEBEAR_BASE,
} from "@music-player/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Dice6, Pencil, RotateCcw, X } from "lucide-react";
import type { FormEvent, ReactNode } from "react";
import { useEffect, useState } from "react";
import { adjectives, animals, uniqueNamesGenerator } from "unique-names-generator";
import { PageWrapper } from "../../components/PageWrapper.js";
import { RouteErrorFallback } from "../../components/RouteErrorFallback.js";
import { getAvatarUrl } from "../../lib/avatar.js";
import { updateAlias } from "../../lib/profile.js";

export const Route = createFileRoute("/_app/profile")({
  errorComponent: RouteErrorFallback,
  component: ProfilePage,
});

const STYLE_LABELS: Record<string, string> = {
  "fun-emoji": "Fun Emoji",
  thumbs: "Thumbs",
  "pixel-art": "Pixel Art",
  bottts: "Bottts",
  shapes: "Shapes",
  adventurer: "Adventure",
};

function rollName(): string {
  const name = uniqueNamesGenerator({
    dictionaries: [adjectives, animals],
    separator: " ",
    style: "capital",
  });
  const num = Math.floor(Math.random() * 99) + 1;
  return `${name} ${num}`;
}

function ProfilePage(): ReactNode {
  const queryClient = useQueryClient();
  const router = useRouter();
  const { user } = Route.useRouteContext();

  const [editing, setEditing] = useState(false);
  const [aliasInput, setAliasInput] = useState(user?.display_name ?? "");
  const [avatarStyle, setAvatarStyle] = useState<string | null>(user?.avatar_style ?? null);
  const [pickerSeed, setPickerSeed] = useState(
    () => user?.avatar_seed ?? Math.random().toString(36).slice(2),
  );
  const [message, setMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function openEdit(): void {
    setAliasInput(user?.display_name ?? "");
    setAvatarStyle(user?.avatar_style ?? null);
    setPickerSeed(user?.avatar_seed ?? Math.random().toString(36).slice(2));
    setErrorMessage(null);
    setMessage(null);
    setEditing(true);
  }

  function cancelEdit(): void {
    setEditing(false);
    setErrorMessage(null);
  }

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(null), 2500);
    return () => window.clearTimeout(timer);
  }, [message]);

  const updateMutation = useMutation({
    mutationFn: ({
      alias_name,
      avatar_style: style,
      avatar_seed: seed,
    }: {
      alias_name: string;
      avatar_style: string | null;
      avatar_seed: string | null;
    }) => updateAlias({ data: { alias_name, avatar_style: style, avatar_seed: seed } }),
    onSuccess: async (result) => {
      setErrorMessage(null);
      setAliasInput(result.display_name);
      setEditing(false);
      setMessage(result.alias_name ? `Saved as @${result.display_name}` : "Reset to Slack name");
      await Promise.all([
        router.invalidate(),
        queryClient.invalidateQueries({ queryKey: ["playlist-today"] }),
        queryClient.invalidateQueries({ queryKey: ["now-playing"] }),
        queryClient.invalidateQueries({ queryKey: ["leaderboard-rankings"] }),
        queryClient.invalidateQueries({ queryKey: ["leaderboard-achievements"] }),
      ]);
    },
    onError: (error) => {
      setMessage(null);
      setErrorMessage(error instanceof Error ? error.message : "Failed to update alias");
    },
  });

  function validateAlias(value: string): string | null {
    const trimmed = value.trim();
    if (trimmed.length === 0) return null;
    if (trimmed.length < ALIAS_MIN_LENGTH || trimmed.length > ALIAS_MAX_LENGTH) {
      return `Alias must be ${ALIAS_MIN_LENGTH}-${ALIAS_MAX_LENGTH} characters`;
    }
    return null;
  }

  async function handleSave(e: FormEvent): Promise<void> {
    e.preventDefault();
    const validation = validateAlias(aliasInput);
    if (validation) {
      setErrorMessage(validation);
      setMessage(null);
      return;
    }
    await updateMutation.mutateAsync({
      alias_name: aliasInput,
      avatar_style: avatarStyle,
      avatar_seed: avatarStyle !== null ? pickerSeed : null,
    });
  }

  async function handleReset(): Promise<void> {
    setErrorMessage(null);
    setAvatarStyle(null);
    await updateMutation.mutateAsync({ alias_name: "", avatar_style: null, avatar_seed: null });
  }

  const currentAvatarUrl = getAvatarUrl(
    user?.display_name ?? "",
    user?.avatar_url ?? null,
    user?.avatar_style ?? null,
    user?.avatar_seed ?? null,
  );
  const currentName = user?.display_name ?? "";

  // Edit-mode preview: @name text updates live; avatar images use pickerSeed (only changes on Shuffle)
  const previewName =
    aliasInput.trim().length >= ALIAS_MIN_LENGTH ? aliasInput.trim() : currentName;
  const previewAvatarUrl = getAvatarUrl(pickerSeed, user?.avatar_url ?? null, avatarStyle);

  return (
    <PageWrapper title="Profile">
      <section className="mx-auto w-full max-w-xl rounded-xl bg-surface p-5 md:p-6">
        {!editing ? (
          /* View mode */
          <div className="flex items-center gap-4">
            {currentAvatarUrl ? (
              <img
                src={currentAvatarUrl}
                alt={currentName}
                className="h-14 w-14 shrink-0 rounded-full object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-xl font-bold text-text-muted">
                {currentName.charAt(0).toUpperCase()}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-semibold text-text-primary">@{currentName}</p>
              {user?.avatar_style && (
                <p className="text-xs text-text-muted capitalize">
                  {STYLE_LABELS[user.avatar_style] ?? user.avatar_style} avatar
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={openEdit}
              className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
            >
              <Pencil size={14} />
              Edit
            </button>
          </div>
        ) : (
          /* Edit mode */
          <>
            {/* Live preview */}
            <div className="mb-5 flex items-center gap-3">
              {previewAvatarUrl ? (
                <img
                  src={previewAvatarUrl}
                  alt={previewName}
                  className="h-12 w-12 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-elevated text-lg font-bold text-text-muted">
                  {previewName.charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <p className="text-xs text-text-muted">Preview</p>
                <p className="text-lg font-semibold text-text-primary">@{previewName}</p>
              </div>
            </div>

            <form onSubmit={handleSave} className="flex flex-col gap-4">
              {/* Alias input */}
              <div className="flex flex-col gap-1.5">
                <label htmlFor="alias-input" className="text-sm font-medium text-text-primary">
                  Alias
                </label>
                <div className="flex gap-2">
                  <div className="relative min-w-0 flex-1">
                    <input
                      id="alias-input"
                      type="text"
                      value={aliasInput}
                      onChange={(e) => setAliasInput(e.target.value)}
                      maxLength={ALIAS_MAX_LENGTH}
                      placeholder={user?.display_name ?? "Your Slack name"}
                      className="w-full rounded-lg border border-border bg-surface-elevated py-2 pl-3 pr-8 text-sm text-text-primary placeholder-text-muted outline-none focus:border-green-accent"
                    />
                    {aliasInput.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setAliasInput("")}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary"
                        aria-label="Clear input"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setAliasInput(rollName())}
                    title="Roll a random name"
                    className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface-elevated px-3 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
                  >
                    <Dice6 size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={updateMutation.isPending}
                    title="Reset to Slack name and avatar"
                    className={`flex cursor-pointer items-center justify-center rounded-lg border px-3 py-2 transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                      avatarStyle !== null || aliasInput !== currentName
                        ? "border-red-accent/40 bg-red-accent/10 text-red-accent hover:bg-red-accent/20"
                        : "border-border bg-surface-elevated text-text-muted hover:bg-surface-hover hover:text-text-primary"
                    }`}
                  >
                    <RotateCcw size={15} />
                  </button>
                </div>
                <p className="text-xs text-text-muted">
                  {ALIAS_MIN_LENGTH}–{ALIAS_MAX_LENGTH} characters. Clear to use your Slack name.
                </p>
              </div>

              {/* Avatar type selector */}
              <div className="flex flex-col gap-2">
                <p className="text-sm font-medium text-text-primary">Avatar</p>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAvatarStyle(null)}
                    className={`flex flex-col items-center gap-2 rounded-lg border p-3 text-xs font-medium transition-colors ${
                      avatarStyle === null
                        ? "border-green-accent bg-surface-elevated text-text-primary"
                        : "border-border bg-surface text-text-muted hover:bg-surface-elevated"
                    }`}
                  >
                    {user?.avatar_url ? (
                      <img
                        src={user.avatar_url}
                        alt="Slack avatar"
                        className="h-10 w-10 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-elevated text-base font-bold text-text-muted">
                        {previewName.charAt(0).toUpperCase()}
                      </div>
                    )}
                    Slack Avatar
                  </button>

                  <button
                    type="button"
                    onClick={() => setAvatarStyle(avatarStyle ?? "fun-emoji")}
                    className={`flex flex-col items-center gap-2 rounded-lg border p-3 text-xs font-medium transition-colors ${
                      avatarStyle !== null
                        ? "border-green-accent bg-surface-elevated text-text-primary"
                        : "border-border bg-surface text-text-muted hover:bg-surface-elevated"
                    }`}
                  >
                    <img
                      src={`${DICEBEAR_BASE}/fun-emoji/svg?seed=${pickerSeed}`}
                      alt="Generated avatar"
                      className="h-10 w-10 rounded-full"
                    />
                    Generated
                  </button>
                </div>

                {/* Style picker — only shown when Generated is selected */}
                {avatarStyle !== null && (
                  <div className="rounded-lg border border-border bg-surface-elevated p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-xs text-text-muted">Choose a style</span>
                      <button
                        type="button"
                        onClick={() => setPickerSeed(Math.random().toString(36).slice(2))}
                        title="Shuffle all avatars"
                        className="flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-text-secondary transition-colors hover:bg-surface hover:text-text-primary"
                      >
                        <Dice6 size={13} />
                        Shuffle
                      </button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {AVATAR_STYLES.map((style) => (
                        <button
                          key={style}
                          type="button"
                          onClick={() => setAvatarStyle(style)}
                          className={`flex flex-col items-center gap-1.5 rounded-lg border p-2 text-xs transition-colors ${
                            avatarStyle === style
                              ? "border-green-accent bg-surface text-text-primary"
                              : "border-transparent text-text-muted hover:border-border hover:bg-surface"
                          }`}
                        >
                          <img
                            src={`${DICEBEAR_BASE}/${style}/svg?seed=${pickerSeed}`}
                            alt={style}
                            className="h-9 w-9 rounded-full"
                          />
                          <span className="text-center leading-tight">
                            {STYLE_LABELS[style] ?? style}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {errorMessage && <p className="text-xs text-red-accent">{errorMessage}</p>}

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={updateMutation.isPending}
                  className="cursor-pointer rounded-lg bg-green-accent px-4 py-2 text-sm font-semibold text-page-bg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {updateMutation.isPending ? "Saving..." : "Save"}
                </button>
                <button
                  type="button"
                  onClick={cancelEdit}
                  disabled={updateMutation.isPending}
                  className="cursor-pointer rounded-lg border border-border bg-surface-elevated px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Cancel
                </button>
              </div>
            </form>
          </>
        )}

        {message && <p className="mt-4 text-xs text-green-accent">{message}</p>}
      </section>
    </PageWrapper>
  );
}
