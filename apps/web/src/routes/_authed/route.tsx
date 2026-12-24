import { onlineManager, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createFileRoute,
  Link,
  Outlet,
  useNavigate,
} from "@tanstack/react-router";
import {
  Bookmark,
  Clock,
  Library,
  LogOut,
  Map as MapIcon,
  Menu,
  Plus,
  Settings,
} from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getMe } from "../../lib/api-client";
import { requestBookmarkDialog } from "../../lib/bookmark-dialog";
import { performLogout } from "../../lib/logout";

export const Route = createFileRoute("/_authed")({
  ssr: false,
  component: AuthedLayout,
});

function AuthedLayout() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [isRestored, setIsRestored] = useState(false);
  const isOnline = useSyncExternalStore(onlineManager.subscribe, () =>
    onlineManager.isOnline(),
  );
  // 세션 확인을 겸한다. 세션이 없으면 api-client가 로그인 화면으로 보낸다.
  const meQuery = useQuery({
    queryKey: ["me"],
    queryFn: getMe,
    // 끊겼을 때만 다시 확인해, 연결이 돌아오면 안내를 거둔다.
    refetchInterval: (query) =>
      query.state.status === "error" ? 15_000 : false,
  });
  // 다시 확인하는 동안에는 failureCount가 0으로 돌아가므로 마지막 결과도 함께 본다.
  const isDisconnected =
    !isOnline ||
    meQuery.failureCount > 0 ||
    (meQuery.errorUpdateCount > 0 && !meQuery.isSuccess);

  useEffect(() => {
    // Restore the IndexedDB snapshot first so the first render already has the
    // last known data; queries then refetch in the background because restored
    // data is stale. Waiting for the session here would add the supabase chunk
    // and, offline, ~30s of token refresh retries before anything shows.
    void import("../../lib/query-persist")
      .then(({ startQueryPersistence }) =>
        startQueryPersistence(queryClient, { buster: __BUILD_ID__ }),
      )
      .catch(() => undefined)
      .then(() => setIsRestored(true));
  }, [queryClient]);

  async function handleLogout() {
    await performLogout(queryClient);
  }

  async function handleAddBookmark() {
    // 라이브러리에서 누르면 보던 필터를 그대로 둔다.
    if (window.location.pathname !== "/") {
      await navigate({ to: "/" });
    }
    requestBookmarkDialog();
  }

  return (
    <div className="app-shell">
      <header className="glass-header hidden sm:block">
        <div className="glass-header-inner">
          <Link className="brand-mark" to="/">
            <span className="brand-icon">
              <Bookmark className="h-4 w-4" />
            </span>
            <span className="hidden sm:inline">My Bookmark</span>
          </Link>
          <DesktopMenu
            onLogout={() => void handleLogout()}
            onNavigate={(to) => void navigate({ to })}
          />
        </div>
      </header>

      <div className="content-frame">
        {isDisconnected ? (
          <p className="notice mb-4" role="status">
            서버와 연결되지 않아 저장된 내용을 보여 드려요.
          </p>
        ) : null}
        {isRestored ? <Outlet /> : null}
      </div>

      <nav aria-label="모바일 주요 메뉴" className="mobile-tab-bar">
        <MobileNavLink
          icon={<Library className="h-5 w-5" />}
          label="라이브러리"
          to="/"
        />
        <MobileNavLink
          icon={<MapIcon className="h-5 w-5" />}
          label="지도"
          to="/map"
        />
        <button
          aria-label="북마크 추가"
          className="mobile-add-action"
          onClick={() => void handleAddBookmark()}
          type="button"
        >
          <span className="mobile-add-icon">
            <Plus className="h-5 w-5" />
          </span>
          추가
        </button>
        <MobileNavLink
          icon={<Clock className="h-5 w-5" />}
          label="리마인더"
          to="/reminders"
        />
        <MobileNavLink
          icon={<Settings className="h-5 w-5" />}
          label="설정"
          to="/settings"
        />
      </nav>
    </div>
  );
}

type DesktopDestination = "/" | "/map" | "/reminders" | "/settings";

export function DesktopMenu({
  onLogout,
  onNavigate,
}: {
  onLogout: () => void;
  onNavigate: (to: DesktopDestination) => void;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    const dismissOutside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const dismissWithEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissWithEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissWithEscape);
    };
  }, [open]);

  const runAction = (action: () => void) => {
    setOpen(false);
    triggerRef.current?.focus();
    action();
  };

  return (
    <div className="relative hidden sm:block" ref={menuRef}>
      <button
        aria-expanded={open}
        aria-controls="desktop-menu-popover"
        aria-label="데스크톱 메뉴"
        className="icon-button"
        onClick={() => setOpen((current) => !current)}
        ref={triggerRef}
        type="button"
      >
        <Menu className="h-5 w-5" />
      </button>
      {open ? (
        <nav
          aria-label="데스크톱 메뉴 항목"
          className="popover-surface"
          id="desktop-menu-popover"
        >
          <button
            className="menu-item"
            onClick={() => runAction(() => onNavigate("/"))}
            type="button"
          >
            <Library className="h-4 w-4" /> 라이브러리
          </button>
          <button
            className="menu-item"
            onClick={() => runAction(() => onNavigate("/map"))}
            type="button"
          >
            <MapIcon className="h-4 w-4" /> 지도
          </button>
          <button
            className="menu-item"
            onClick={() => runAction(() => onNavigate("/reminders"))}
            type="button"
          >
            <Clock className="h-4 w-4" /> 리마인더
          </button>
          <button
            className="menu-item"
            onClick={() => runAction(() => onNavigate("/settings"))}
            type="button"
          >
            <Settings className="h-4 w-4" /> 설정
          </button>
          <div
            className="my-1 border-t"
            style={{ borderColor: "var(--line)" }}
          />
          <button
            className="menu-item text-danger"
            onClick={() => runAction(onLogout)}
            type="button"
          >
            <LogOut className="h-4 w-4" /> 로그아웃
          </button>
        </nav>
      ) : null}
    </div>
  );
}

function MobileNavLink({
  to,
  icon,
  label,
}: {
  to: string;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <Link
      activeProps={{ className: "mobile-nav-active" }}
      className="mobile-nav-item"
      onClick={() => {
        // 지금 보고 있는 탭을 다시 누르면 맨 위로 간다.
        if (window.location.pathname === to) {
          window.scrollTo(0, 0);
        }
      }}
      to={to}
    >
      {icon}
      {label}
    </Link>
  );
}
