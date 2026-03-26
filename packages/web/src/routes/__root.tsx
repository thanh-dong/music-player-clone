import type { AuthUser } from "@music-player/shared";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRootRouteWithContext, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { Component, type ReactNode } from "react";
import { VinylDoodle } from "../components/doodles/index.js";
import { getAuthUser } from "../lib/auth.js";
import { createQueryClient } from "../lib/query-client.js";
import { NotFoundPage } from "./not-found.js";
import "../styles/app.css";

const queryClient = createQueryClient();

export interface RouterContext {
  user: AuthUser | null;
}

// ─── Error Boundary ──────────────────────────────────────────────────────────

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message = error instanceof Error ? error.message : "Unknown error";
    return { hasError: true, message };
  }

  override componentDidCatch(error: unknown, info: { componentStack: string }): void {
    console.error("[ErrorBoundary] Uncaught error:", error, info.componentStack);
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-page-bg px-4 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-accent/10">
            <span className="text-2xl text-red-accent">!</span>
          </div>
          <h1 className="text-xl font-semibold text-text-primary">Something went wrong</h1>
          <p className="max-w-sm text-sm text-text-secondary">
            An unexpected error occurred. Please reload the page.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-2 rounded-lg bg-green-accent px-5 py-2 text-sm font-semibold text-page-bg transition-colors hover:bg-green-hover"
          >
            Reload Page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ─── Root pending (loading) component ────────────────────────────────────────

function RootPending(): ReactNode {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-page-bg">
      <VinylDoodle className="h-10 w-10 text-green-accent" />
    </div>
  );
}

// ─── Route ───────────────────────────────────────────────────────────────────

export const Route = createRootRouteWithContext<RouterContext>()({
  beforeLoad: async () => {
    const user = await getAuthUser();
    return { user };
  },
  notFoundComponent: NotFoundPage,
  pendingComponent: RootPending,
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "SilentiumFM" },
    ],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Serif+Display&family=JetBrains+Mono:wght@400;500;600&display=swap",
      },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
    ],
  }),
  component: RootComponent,
});

function RootComponent(): ReactNode {
  return (
    <QueryClientProvider client={queryClient}>
      <RootDocument>
        <ErrorBoundary>
          <Outlet />
        </ErrorBoundary>
      </RootDocument>
    </QueryClientProvider>
  );
}

interface RootDocumentProps {
  children: ReactNode;
}

function RootDocument({ children }: Readonly<RootDocumentProps>): ReactNode {
  return (
    <html lang="en">
      <head suppressHydrationWarning>
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: intentional inline theme init
          dangerouslySetInnerHTML={{
            __html: `(function(){var t=localStorage.getItem('theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme:dark)').matches)){document.documentElement.setAttribute('data-theme','dark');}})();`,
          }}
        />
        <HeadContent />
      </head>
      <body className="bg-page-bg antialiased" suppressHydrationWarning>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
