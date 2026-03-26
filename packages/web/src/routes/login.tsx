import { createFileRoute, redirect, useSearch } from "@tanstack/react-router";
import { AlertCircle, Moon, Radio, Slack, Sun } from "lucide-react";
import type { ReactNode } from "react";
import { z } from "zod";
import {
  CoffeeBeanDoodle,
  DancingCupDoodle,
  GuitarDoodle,
  HeartDoodle,
  MusicNoteDoodle,
  PartyLightsDoodle,
  SleepyHeadphonesDoodle,
  SpeakerDoodle,
  StarDoodle,
  VinylDoodle,
} from "../components/doodles/index.js";
import { RouteErrorFallback } from "../components/RouteErrorFallback.js";
import { useTheme } from "../hooks/useTheme.js";

const loginSearchSchema = z.object({
  error: z.enum(["auth_failed", "network_error"]).optional(),
});

const errorMessages: Record<string, string> = {
  auth_failed: "Login failed. Please try again.",
  network_error: "Network error during login. Check your connection.",
};

export const Route = createFileRoute("/login")({
  errorComponent: RouteErrorFallback,
  validateSearch: loginSearchSchema,
  beforeLoad: ({ context }) => {
    if (context.user) {
      throw redirect({ to: "/" });
    }
  },
  component: LoginPage,
});

function LoginPage(): ReactNode {
  const { error } = useSearch({ from: "/login" });
  const { theme, toggleTheme } = useTheme();
  return (
    <div className="relative flex min-h-dvh w-full bg-page-bg">
      <LeftPanel />
      <RightPanel error={error} />
      <button
        type="button"
        onClick={toggleTheme}
        className="absolute top-4 right-4 z-20 flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-surface shadow-2xs transition-colors hover:bg-surface-hover"
        aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      >
        {theme === "dark" ? (
          <Sun className="h-4 w-4 text-accent-primary" />
        ) : (
          <Moon className="h-4 w-4 text-text-secondary" />
        )}
      </button>
    </div>
  );
}

function LeftPanel(): ReactNode {
  return (
    <div className="relative hidden w-[720px] shrink-0 lg:flex flex-col justify-end p-12 bg-gradient-to-br from-accent-soft/50 via-page-bg to-accent-soft/30">
      {/* Gradient overlay */}
      <div className="absolute inset-0" style={{ background: "var(--gradient-page-bg-overlay)" }} />

      {/* Party lights at top */}
      <div className="pointer-events-none absolute top-8 left-8 right-8">
        <PartyLightsDoodle className="w-full h-12 text-accent-primary/60" />
      </div>

      {/* Vinyl record dancing - top left */}
      <div className="pointer-events-none absolute top-24 left-16">
        <VinylDoodle className="h-24 w-24 text-accent-secondary/70" />
      </div>

      {/* Sleepy headphones - top right */}
      <div className="pointer-events-none absolute top-20 right-20">
        <SleepyHeadphonesDoodle className="h-20 w-20 text-accent-primary/60" />
      </div>

      {/* Guitar - left side */}
      <div className="pointer-events-none absolute top-1/2 left-8 -translate-y-1/2">
        <GuitarDoodle className="h-32 w-20 text-accent-secondary/50" />
      </div>

      {/* Coffee bean doodle - main character center */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center pb-16">
        <CoffeeBeanDoodle className="h-56 w-56 text-accent-primary/85" />
      </div>

      {/* Dancing cup - bottom left */}
      <div className="pointer-events-none absolute bottom-32 left-24">
        <DancingCupDoodle className="h-20 w-16 text-accent-secondary/70" />
      </div>

      {/* Excited speaker - bottom right */}
      <div className="pointer-events-none absolute bottom-28 right-16">
        <SpeakerDoodle className="h-24 w-20 text-accent-primary/70" />
      </div>

      {/* Heart - floating near speaker */}
      <div className="pointer-events-none absolute bottom-48 right-32">
        <HeartDoodle className="h-12 w-10 text-accent-secondary/50" />
      </div>

      {/* Star - floating */}
      <div className="pointer-events-none absolute top-1/3 right-12">
        <StarDoodle className="h-14 w-10 text-accent-secondary/40" />
      </div>

      {/* Floating music notes decoration */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <MusicNoteDoodle className="absolute top-48 left-32 h-6 w-6 text-accent-secondary/25 animate-float" />
        <MusicNoteDoodle className="absolute top-36 right-40 h-5 w-5 text-accent-primary/20 animate-float [animation-delay:-1s]" />
        <MusicNoteDoodle className="absolute bottom-40 left-1/3 h-4 w-4 text-accent-secondary/20 animate-float [animation-delay:-2s]" />
        <MusicNoteDoodle className="absolute top-60 right-28 h-7 w-7 text-accent-primary/15 animate-float [animation-delay:-3s]" />
        <MusicNoteDoodle className="absolute bottom-56 right-1/3 h-5 w-5 text-accent-secondary/25 animate-float [animation-delay:-4s]" />
        <MusicNoteDoodle className="absolute top-28 left-1/2 h-4 w-4 text-accent-primary/20 animate-float [animation-delay:-2.5s]" />
      </div>

      {/* Brand content */}
      <div className="relative z-10 flex flex-col gap-4">
        <div className="flex items-center gap-1">
          <span className="font-serif text-4xl text-text-primary tracking-tight">silentium.fm</span>
          <div className="flex flex-col gap-1 mt-2">
            <span className="w-2 h-2 rounded-full bg-accent-primary" />
            <span className="w-1.5 h-1.5 rounded-full bg-accent-secondary" />
          </div>
        </div>
        <p className="font-jakarta text-text-secondary text-xl font-normal leading-relaxed">
          Your office jukebox.
          <br />
          Vote. Queue. Vibe together.
        </p>
      </div>
    </div>
  );
}

interface RightPanelProps {
  error?: string;
}

function RightPanel({ error }: RightPanelProps): ReactNode {
  return (
    <div className="flex flex-1 items-center justify-center bg-surface px-6 py-8 sm:px-12 md:px-20 md:py-12">
      <div className="flex w-full max-w-[360px] flex-col items-center gap-6 sm:gap-8">
        <WelcomeGroup />
        {error && (
          <div className="flex w-full items-start gap-2 rounded-lg border border-accent-primary/20 bg-accent-soft px-3 py-2.5">
            <AlertCircle size={15} className="mt-0.5 shrink-0 text-accent-primary" />
            <p className="text-sm text-accent-primary">
              {errorMessages[error] ?? "Login failed. Please try again."}
            </p>
          </div>
        )}
        <SlackButton href="/auth/slack" />
        <RadioListenButton href="/radio" />
        {import.meta.env.DEV && <DevLoginButton />}
      </div>
    </div>
  );
}

function WelcomeGroup(): ReactNode {
  return (
    <div className="flex w-full flex-col items-center gap-2">
      <div className="flex items-center gap-1">
        <span className="font-serif text-4xl text-text-primary tracking-tight">silentium.fm</span>
        <div className="flex flex-col gap-1 mt-2">
          <span className="w-2 h-2 rounded-full bg-accent-primary" />
          <span className="w-1.5 h-1.5 rounded-full bg-accent-secondary" />
        </div>
      </div>
      <p className="font-jakarta text-text-secondary text-sm font-normal">Sign in to continue</p>
    </div>
  );
}

interface SlackButtonProps {
  href: string;
}

function SlackButton({ href }: SlackButtonProps): ReactNode {
  return (
    <a
      href={href}
      className="focus-ring flex w-full h-[52px] cursor-pointer items-center justify-center gap-3 rounded-xl bg-accent-primary transition-colors duration-200 hover:bg-accent-primary-hover"
    >
      <Slack size={22} color="var(--color-page-bg)" strokeWidth={2} />
      <span className="font-jakarta text-text-inverse text-base font-semibold">
        Sign in with Slack
      </span>
    </a>
  );
}

interface RadioListenButtonProps {
  href: string;
}

function RadioListenButton({ href }: RadioListenButtonProps): ReactNode {
  return (
    <a
      href={href}
      className="focus-ring flex w-full h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-border bg-page-bg transition-colors duration-200 hover:bg-surface-hover"
    >
      <Radio size={16} className="text-green-accent" strokeWidth={2} />
      <span className="font-jakarta text-text-primary text-sm font-semibold">
        Listen SilentiumFM
      </span>
    </a>
  );
}

function DevLoginButton(): ReactNode {
  return (
    <a
      href="/auth/dev-login"
      className="focus-ring flex w-full h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg border border-text-muted/30 bg-surface transition-colors duration-200 hover:bg-surface-hover"
    >
      <span className="font-jakarta text-text-secondary text-sm font-medium">
        Dev Login (Skip Slack)
      </span>
    </a>
  );
}
