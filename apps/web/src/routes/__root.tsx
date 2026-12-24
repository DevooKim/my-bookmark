import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useState } from "react";
import { showAppUpdateToast, watchForAppUpdate } from "../lib/app-update";
import { registerServiceWorker } from "../lib/service-worker";
import { applyTheme } from "../lib/theme";
import appCss from "../styles.css?url";

// sonner stays out of the entry chunk; toasts only fire after interaction.
const Toaster = lazy(() =>
  import("sonner").then((module) => ({ default: module.Toaster })),
);

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      { name: "theme-color", content: "#f2f2f7" },
      { name: "color-scheme", content: "light dark" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "Bookmark" },
      { title: "My Bookmark" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/icons/icon-192.png" },
    ],
    scripts: [{ children: `(${applyTheme})()` }],
  }),
  component: App,
  shellComponent: RootDocument,
});

function App() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 30_000 } },
      }),
  );

  useEffect(() => {
    // dev has no version.json matching the running bundle.
    if (!import.meta.env.PROD) {
      return;
    }
    return watchForAppUpdate({
      currentBuildId: __BUILD_ID__,
      onUpdate: () => void showAppUpdateToast(),
    });
  }, []);

  useEffect(() => {
    void registerServiceWorker();

    applyTheme();
    // 앱을 켜 둔 채 해가 져서 시스템 테마가 바뀌어도 따라간다.
    const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
    systemTheme.addEventListener("change", applyTheme);
    return () => systemTheme.removeEventListener("change", applyTheme);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <Outlet />
      <Suspense fallback={null}>
        <Toaster richColors position="top-center" />
      </Suspense>
    </QueryClientProvider>
  );
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    // 인라인 스크립트가 하이드레이션 전에 dark 클래스를 붙인다.
    <html lang="ko" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
