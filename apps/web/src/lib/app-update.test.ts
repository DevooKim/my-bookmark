import { describe, expect, it, vi } from "vitest";
import { fetchDeployedBuildId, watchForAppUpdate } from "./app-update";

const respond = (body: unknown, ok = true) =>
  vi.fn().mockResolvedValue({ ok, json: () => Promise.resolve(body) });

function createDoc() {
  const listeners = new Set<() => void>();
  const doc = {
    visibilityState: "visible" as DocumentVisibilityState,
    addEventListener: vi.fn((_type: string, listener: () => void) => {
      listeners.add(listener);
    }),
    removeEventListener: vi.fn((_type: string, listener: () => void) => {
      listeners.delete(listener);
    }),
  };
  return {
    doc: doc as unknown as Document,
    show: () => {
      for (const listener of listeners) listener();
    },
    listenerCount: () => listeners.size,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("fetchDeployedBuildId", () => {
  it("reads the build id without using the HTTP cache", async () => {
    const fetcher = respond({ buildId: "b2" });

    expect(await fetchDeployedBuildId(fetcher)).toBe("b2");
    expect(fetcher).toHaveBeenCalledWith("/version.json", {
      cache: "no-store",
    });
  });

  it("returns null for failed, malformed, or rejected responses", async () => {
    expect(await fetchDeployedBuildId(respond({ buildId: "b2" }, false))).toBe(
      null,
    );
    expect(await fetchDeployedBuildId(respond({ buildId: 3 }))).toBe(null);
    expect(await fetchDeployedBuildId(respond("<html>"))).toBe(null);
    expect(
      await fetchDeployedBuildId(vi.fn().mockRejectedValue(new Error("x"))),
    ).toBe(null);
  });
});

describe("watchForAppUpdate", () => {
  it("stays quiet while the deployed build matches", async () => {
    const onUpdate = vi.fn();
    const { doc } = createDoc();

    watchForAppUpdate({
      currentBuildId: "b1",
      onUpdate,
      fetcher: respond({ buildId: "b1" }),
      doc,
      setIntervalFn: vi.fn(),
      clearIntervalFn: vi.fn(),
    });
    await flush();

    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("notifies once when the app returns to the foreground on a new build", async () => {
    const onUpdate = vi.fn();
    const { doc, show, listenerCount } = createDoc();
    const fetcher = respond({ buildId: "b1" });
    let time = 0;
    const clearIntervalFn = vi.fn();

    watchForAppUpdate({
      currentBuildId: "b1",
      onUpdate,
      fetcher,
      doc,
      now: () => time,
      setIntervalFn: vi.fn(() => "interval"),
      clearIntervalFn,
    });
    await flush();

    fetcher.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ buildId: "b2" }),
    });
    time += 10_000;
    show();
    await flush();
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(onUpdate).not.toHaveBeenCalled();

    time += 60_000;
    show();
    await flush();
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(listenerCount()).toBe(0);
    expect(clearIntervalFn).toHaveBeenCalledWith("interval");

    time += 120_000;
    show();
    await flush();
    expect(onUpdate).toHaveBeenCalledTimes(1);
  });

  it("stops checking after cleanup", async () => {
    const onUpdate = vi.fn();
    const { doc, show } = createDoc();
    const fetcher = respond({ buildId: "b2" });

    const stop = watchForAppUpdate({
      currentBuildId: "b1",
      onUpdate,
      fetcher,
      doc,
      setIntervalFn: vi.fn(),
      clearIntervalFn: vi.fn(),
    });
    stop();
    await flush();
    show();
    await flush();

    expect(onUpdate).not.toHaveBeenCalled();
  });
});
