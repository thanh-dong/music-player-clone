import { DEV_USER_SLACK_ID } from "@music-player/shared";
import { Link, useRouteContext, useRouter, useRouterState } from "@tanstack/react-router";
import {
  FlaskConical,
  History,
  LayoutDashboard,
  Lightbulb,
  ListMusic,
  LogOut,
  Settings,
  Trophy,
  X,
} from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { logoutUser } from "../lib/auth.js";
import { getAvatarUrl } from "../lib/avatar.js";
import { MusicNoteDoodle } from "./doodles/index.js";

interface SidebarProps {
  open: boolean;
  onClose: () => void;
}

interface NavItemConfig {
  icon: ComponentType<{ size: number; className?: string }>;
  label: string;
  to: string;
  adminOnly?: boolean;
  hideInDemo?: boolean;
  adminSection?: boolean;
  requiresFeatureFlag?: boolean;
}

const NAV_ITEMS: NavItemConfig[] = [
  { icon: LayoutDashboard, label: "Dashboard", to: "/" },
  { icon: Trophy, label: "Leaderboard", to: "/leaderboard" },
  { icon: History, label: "History", to: "/history" },
  { icon: Lightbulb, label: "Ideas", to: "/feature-requests" },
  { icon: ListMusic, label: "Playlists", to: "/playlists", hideInDemo: true },
  {
    icon: Settings,
    label: "Settings",
    to: "/admin",
    adminOnly: true,
    adminSection: true,
  },
  {
    icon: FlaskConical,
    label: "DevTool",
    to: "/devtool",
    hideInDemo: true,
    requiresFeatureFlag: true,
  },
];

const navItemBase =
  "focus-ring flex w-full items-center gap-3 rounded-lg px-4 py-2.5 transition-colors duration-200";

const navItemVariants: Record<"active" | "inactive", string> = {
  active: "bg-accent-soft",
  inactive: "hover:bg-surface-hover",
};

const navIconVariants: Record<"active" | "inactive", string> = {
  active: "text-accent-primary",
  inactive: "text-text-secondary",
};

const navLabelVariants: Record<"active" | "inactive", string> = {
  active: "text-text-primary",
  inactive: "text-text-secondary",
};

export function Sidebar({ open, onClose }: SidebarProps): ReactNode {
  const routerState = useRouterState();
  const currentPath = routerState.location.pathname;
  const { user } = useRouteContext({ from: "/_app" });
  const router = useRouter();
  const isAdmin = user?.is_admin ?? false;
  const isDemo = user?.is_demo ?? false;
  const demoModeEnabled = user?.demo_mode_enabled ?? false;
  const avatarUrl = getAvatarUrl(
    user?.display_name ?? "",
    user?.avatar_url ?? null,
    user?.avatar_style ?? null,
    user?.avatar_seed ?? null,
  );

  const visibleItems = NAV_ITEMS.filter(
    (item) =>
      (!item.adminOnly || isAdmin) &&
      (!item.hideInDemo || !isDemo) &&
      (!item.requiresFeatureFlag || demoModeEnabled),
  );

  async function handleLogout(): Promise<void> {
    try {
      await logoutUser();
    } finally {
      await router.navigate({ to: "/login" });
    }
  }

  return (
    <aside
      className={`fixed inset-y-0 left-0 z-50 w-60 shrink-0 flex-col bg-surface px-4 pt-6 pb-20 transform transition-transform duration-200 ease-out md:static md:h-full md:flex-col md:translate-x-0 md:flex border-r border-border ${open ? "flex translate-x-0" : "-translate-x-full hidden md:flex"}`}
    >
      <div className="flex items-center justify-between px-2 pb-6 md:justify-center">
        <div className="flex items-center gap-1">
          {/* Logo wordmark style with decorative dots */}
          <span className="font-serif text-2xl text-text-primary tracking-tight">silentium.fm</span>
          <div className="flex flex-col gap-1 mt-1">
            <span className="w-1.5 h-1.5 rounded-full bg-accent-primary" />
            <span className="w-1 h-1 rounded-full bg-accent-secondary" />
          </div>
          {user?.slack_id === DEV_USER_SLACK_ID && (
            <span className="rounded bg-accent-soft px-1.5 py-0.5 font-jakarta text-[10px] font-semibold text-accent-primary ml-2">
              dev
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-text-muted transition-colors duration-200 hover:text-text-primary md:hidden"
          aria-label="Close navigation menu"
        >
          <X size={18} />
        </button>
      </div>
      <nav aria-label="Main navigation" className="flex flex-col gap-0.5">
        {visibleItems.map((item, index) => {
          const isActive = item.to === "/" ? currentPath === "/" : currentPath.startsWith(item.to);
          const variant = isActive ? "active" : "inactive";
          const Icon = item.icon;
          const prevItem = visibleItems[index - 1];
          const showDivider = item.adminSection && (!prevItem || !prevItem.adminSection);

          return (
            <div key={item.to}>
              {showDivider && <hr className="my-2 border-border" />}
              <Link
                to={item.to}
                onClick={onClose}
                data-demo-target={`nav-${item.label.toLowerCase()}`}
                className={`${navItemBase} ${navItemVariants[variant]}`}
              >
                <Icon size={20} className={navIconVariants[variant]} />
                <span className={`text-sm font-medium ${navLabelVariants[variant]}`}>
                  {item.label}
                </span>
              </Link>
            </div>
          );
        })}
      </nav>
      <div className="mt-auto flex flex-col gap-3">
        {/* Decorative doodle */}
        <div className="flex justify-center py-2 opacity-40">
          <MusicNoteDoodle className="h-6 w-6 text-accent-secondary animate-bounce-gentle" />
        </div>
        <div className="border-t border-border pt-3">
          <div className="flex items-center gap-1 px-1">
            <Link
              to="/profile"
              onClick={onClose}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-3 py-2 transition-colors hover:bg-surface-hover"
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={user?.display_name ?? ""}
                  className="h-7 w-7 shrink-0 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-xs font-bold text-text-muted">
                  {(user?.display_name ?? "?").charAt(0).toUpperCase()}
                </div>
              )}
              <span className="truncate text-sm font-medium text-text-secondary">
                {user?.display_name ?? ""}
              </span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              title="Logout"
              aria-label="Logout"
              className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-hover hover:text-text-primary"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}
