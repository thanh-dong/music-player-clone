import { Link, useRouterState } from "@tanstack/react-router";
import { Ban, Flag, Mic, Settings2, ToggleLeft, Users } from "lucide-react";
import type { ReactNode } from "react";

export function AdminNav(): ReactNode {
  const routerState = useRouterState();
  const currentPath = routerState.location.pathname;

  function linkClass(to: string): string {
    const isActive = currentPath.startsWith(to);
    return isActive
      ? "focus-ring shrink-0 rounded-lg px-4 py-2 text-sm-plus font-semibold transition-colors duration-200 bg-surface-elevated text-text-primary"
      : "focus-ring shrink-0 rounded-lg px-4 py-2 text-sm-plus font-semibold transition-colors duration-200 text-text-secondary hover:text-text-primary";
  }

  return (
    <nav
      aria-label="Admin navigation"
      className="flex gap-1 overflow-x-auto rounded-xl bg-surface p-1 h-fit"
    >
      <Link to="/admin/users" className={linkClass("/admin/users")}>
        <span className="flex items-center gap-1.5">
          <Users size={14} />
          Users
        </span>
      </Link>
      <Link to="/admin/blacklist" className={linkClass("/admin/blacklist")}>
        <span className="flex items-center gap-1.5">
          <Ban size={14} />
          Blacklist
        </span>
      </Link>
      <Link to="/admin/flagged" className={linkClass("/admin/flagged")}>
        <span className="flex items-center gap-1.5">
          <Flag size={14} />
          Flagged
        </span>
      </Link>
      <Link to="/admin/settings" className={linkClass("/admin/settings")}>
        <span className="flex items-center gap-1.5">
          <Settings2 size={14} />
          Settings
        </span>
      </Link>
      <Link to="/admin/features" className={linkClass("/admin/features")}>
        <span className="flex items-center gap-1.5">
          <ToggleLeft size={14} />
          Features
        </span>
      </Link>
      <Link to="/admin/voice-bot" className={linkClass("/admin/voice-bot")}>
        <span className="flex items-center gap-1.5">
          <Mic size={14} />
          Voice Bot
        </span>
      </Link>
    </nav>
  );
}
