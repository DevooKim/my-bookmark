const VERSION_URL = "/version.json";
const CHECK_INTERVAL_MS = 30 * 60 * 1000;
const MIN_CHECK_GAP_MS = 60 * 1000;

type FetchLike = (
  input: string,
  init: { cache: "no-store" },
) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

type UpdateWatcherDeps = {
  currentBuildId: string;
  onUpdate: () => void;
  fetcher?: FetchLike;
  doc?: Pick<
    Document,
    "visibilityState" | "addEventListener" | "removeEventListener"
  >;
  now?: () => number;
  setIntervalFn?: (handler: () => void, ms: number) => unknown;
  clearIntervalFn?: (handle: unknown) => void;
};

// Resolves to null whenever the deployed build cannot be read (offline, dev
// server without version.json, malformed body) so a failed check never nags.
export async function fetchDeployedBuildId(
  fetcher: FetchLike = (input, init) => fetch(input, init),
): Promise<string | null> {
  try {
    const response = await fetcher(VERSION_URL, { cache: "no-store" });
    if (!response.ok) {
      return null;
    }
    const body = await response.json();
    if (
      typeof body === "object" &&
      body !== null &&
      "buildId" in body &&
      typeof body.buildId === "string" &&
      body.buildId.length > 0
    ) {
      return body.buildId;
    }
    return null;
  } catch {
    return null;
  }
}

// Checks on start, whenever the app returns to the foreground (the usual way
// an installed PWA is "reopened"), and on a slow interval for tabs left open.
// Stops for good after the first detected update. Returns a cleanup function.
export function watchForAppUpdate({
  currentBuildId,
  onUpdate,
  fetcher,
  doc = document,
  now = Date.now,
  setIntervalFn = (handler, ms) => window.setInterval(handler, ms),
  clearIntervalFn = (handle) => window.clearInterval(handle as number),
}: UpdateWatcherDeps): () => void {
  let stopped = false;
  let lastCheckedAt = Number.NEGATIVE_INFINITY;

  const stop = () => {
    if (stopped) {
      return;
    }
    stopped = true;
    doc.removeEventListener("visibilitychange", onVisibilityChange);
    clearIntervalFn(interval);
  };

  const check = async () => {
    if (stopped || now() - lastCheckedAt < MIN_CHECK_GAP_MS) {
      return;
    }
    lastCheckedAt = now();
    const deployed = await fetchDeployedBuildId(fetcher);
    if (stopped || deployed === null || deployed === currentBuildId) {
      return;
    }
    stop();
    onUpdate();
  };

  function onVisibilityChange() {
    if (doc.visibilityState === "visible") {
      void check();
    }
  }

  doc.addEventListener("visibilitychange", onVisibilityChange);
  const interval = setIntervalFn(() => void check(), CHECK_INTERVAL_MS);
  void check();

  return stop;
}

export async function showAppUpdateToast(
  reload: () => void = () => window.location.reload(),
): Promise<void> {
  const { toast } = await import("sonner");
  toast("새 버전이 나왔어요", {
    id: "app-update",
    description: "새로고침하면 최신 버전으로 바뀌어요.",
    duration: Number.POSITIVE_INFINITY,
    action: { label: "새로고침", onClick: reload },
  });
}
