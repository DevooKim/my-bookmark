import { afterEach, describe, expect, it, vi } from "vitest";
import {
  classifyRequest,
  clearApiCache,
  handleFetch,
  handleMessage,
  handleShareTarget,
  shouldCacheResponse,
  shouldHandleFetch,
} from "./sw";

describe("service worker cache strategy", () => {
  it("stages image share POSTs and redirects to the authenticated upload page", async () => {
    const form = new FormData();
    form.append(
      "images",
      new File(["image"], "photo.png", { type: "image/png" }),
    );
    const stage = vi.fn().mockResolvedValue("batch-id");
    const request = new Request("https://app.test/share-target", {
      method: "POST",
      body: form,
    });
    vi.spyOn(request, "formData").mockResolvedValue(form);

    const response = await handleShareTarget(request, stage);

    expect(stage).toHaveBeenCalledOnce();
    expect(stage.mock.calls[0]?.[0][0]).toMatchObject({
      name: "photo.png",
      type: "image/png",
    });
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(
      "https://app.test/share-target?id=batch-id",
    );
  });

  it("opens the add sheet for a shared link, even inside a sentence", async () => {
    const share = async (fields: Record<string, string>) => {
      const form = new FormData();
      for (const [name, value] of Object.entries(fields)) {
        form.append(name, value);
      }
      const request = new Request("https://app.test/share-target", {
        method: "POST",
      });
      vi.spyOn(request, "formData").mockResolvedValue(form);
      const response = await handleShareTarget(request);
      expect(response.status).toBe(303);
      return new URL(response.headers.get("location") ?? "");
    };

    const fromText = await share({
      title: "영상",
      text: "이 영상 보세요 https://youtu.be/abc?si=1&t=2",
    });
    expect(fromText.pathname).toBe("/");
    expect(fromText.searchParams.get("add")).toBe(
      "https://youtu.be/abc?si=1&t=2",
    );

    // 링크도 이미지도 없으면 주소창 없는 앱이 막다른 텍스트 화면에 갇히지 않게 안내로 보낸다.
    const nothing = await share({ text: "그냥 글" });
    expect(nothing.pathname).toBe("/share-target");
    expect(nothing.search).toBe("");
  });

  it("does not intercept ordinary API mutations as share targets", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://app.test/api/images", {
      method: "POST",
    });

    await handleFetch(request);

    expect(fetchMock).toHaveBeenCalledWith(request);
  });

  it("leaves Naver map SDK and tile requests to the browser", () => {
    for (const url of [
      "https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=x",
      "https://nrbe.map.naver.net/assets/tile.png",
      "https://ssl.pstatic.net/static/maps/m.png",
    ]) {
      expect(shouldHandleFetch(new Request(url))).toBe(false);
    }
    expect(shouldHandleFetch(new Request("https://app.test/api/places"))).toBe(
      true,
    );
    expect(
      shouldHandleFetch(new Request("https://api.example.com/api/categories")),
    ).toBe(true);
  });

  it("never caches the places API (signed thumbnails, user data)", () => {
    expect(classifyRequest(new Request("https://app.test/api/places"))).toBe(
      "network-only",
    );
  });

  it("uses cache-first only for hashed static assets", () => {
    expect(
      classifyRequest(new Request("https://app.test/assets/app.abc.js")),
    ).toBe("asset-cache-first");
  });

  it("uses network-first for the fixed-name stylesheet", () => {
    expect(
      classifyRequest(new Request("https://app.test/assets/app-styles.css")),
    ).toBe("asset-network-first");
    // hashed assets stay cache-first — only the fixed name revalidates
    expect(
      classifyRequest(new Request("https://app.test/assets/index-abc123.css")),
    ).toBe("asset-cache-first");
  });

  it("serves the deployed stylesheet over a stale cached copy", async () => {
    const stored = new Map<string, Response>();
    const cache = {
      match: (request: Request) => stored.get(request.url),
      put: (request: Request, response: Response) => {
        stored.set(request.url, response);
        return Promise.resolve();
      },
    };
    vi.stubGlobal("caches", {
      match: (request: Request) => stored.get(request.url),
      open: () => Promise.resolve(cache),
    });
    const request = new Request("https://app.test/assets/app-styles.css");
    stored.set(request.url, new Response("body{old:1}", { status: 200 }));
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("body{new:1}", { status: 200 }))
      .mockRejectedValueOnce(new TypeError("offline"));
    vi.stubGlobal("fetch", fetchMock);

    const online = await handleFetch(request);
    await expect(online.text()).resolves.toBe("body{new:1}");

    const offline = await handleFetch(request);
    await expect(offline.text()).resolves.toBe("body{new:1}");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  // Request 생성자로는 navigate 모드를 만들 수 없다.
  const navigation = (path: string) =>
    ({
      method: "GET",
      mode: "navigate",
      url: `https://app.test${path}`,
    }) as Request;

  it("treats only app screens as the offline shell", () => {
    for (const path of ["/", "/map?bookmark=1", "/images/some-id"]) {
      expect(classifyRequest(navigation(path))).toBe("shell-network-first");
    }
    for (const path of ["/version.json", "/icons/icon-192.png", "/api/me"]) {
      expect(classifyRequest(navigation(path))).toBe("network-only");
    }
  });

  it("opens any screen from the stored shell when the server is unreachable or hangs", async () => {
    vi.useFakeTimers();
    const stored = new Map<unknown, Response>();
    vi.stubGlobal("caches", {
      open: async () => ({
        match: async (key: unknown) => stored.get(key)?.clone(),
        put: async (key: unknown, response: Response) => {
          stored.set(key, response);
        },
      }),
    });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("shell"))
      .mockResolvedValueOnce(new Response("css"))
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockReturnValueOnce(new Promise(() => {}))
      .mockReturnValueOnce(new Promise(() => {}))
      .mockResolvedValue(new Response("new shell"));
    vi.stubGlobal("fetch", fetchMock);
    const css = new Request("https://app.test/assets/app-styles.css");

    await handleFetch(navigation("/"));
    await handleFetch(css);
    const offline = await handleFetch(navigation("/reminders"));
    expect(await offline.text()).toBe("shell");

    const answered = vi.fn();
    const hanging = handleFetch(navigation("/settings")).finally(answered);
    await vi.advanceTimersByTimeAsync(2900);
    expect(answered).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(100);
    expect(await (await hanging).text()).toBe("shell");

    // 같은 로드의 CSS까지 또 3초를 기다리면 첫 화면이 두 배로 늦어진다.
    const styles = handleFetch(css);
    await vi.advanceTimersByTimeAsync(0);
    expect(await (await styles).text()).toBe("css");

    // 서버가 돌아온 뒤 새로고침하면 저장본이 아니라 새 셸을 받는다.
    const recovered = await handleFetch(navigation("/"));
    expect(await recovered.text()).toBe("new shell");
    vi.useRealTimers();
  });

  it("uses network-first only for link-only bookmark and category GET requests", () => {
    expect(
      classifyRequest(
        new Request("https://app.test/api/bookmarks?kind=link&cursor=next"),
      ),
    ).toBe("api-network-first");
    expect(
      classifyRequest(
        new Request("https://app.test/api/categories?withCounts=true"),
      ),
    ).toBe("api-network-first");
  });

  it("never caches bookmark lists that may contain signed image URLs", () => {
    expect(classifyRequest(new Request("https://app.test/api/bookmarks"))).toBe(
      "network-only",
    );
    expect(
      classifyRequest(new Request("https://app.test/api/bookmarks?kind=image")),
    ).toBe("network-only");
  });

  it("never caches API mutations or unrelated API reads", () => {
    expect(
      classifyRequest(
        new Request("https://app.test/api/bookmarks", { method: "POST" }),
      ),
    ).toBe("network-only");
    expect(classifyRequest(new Request("https://app.test/api/keys"))).toBe(
      "network-only",
    );
  });

  it("stores only successful cacheable responses", () => {
    expect(shouldCacheResponse(new Response("ok", { status: 200 }))).toBe(true);
    expect(shouldCacheResponse(new Response("missing", { status: 404 }))).toBe(
      false,
    );
  });

  it("clears the API cache on request", async () => {
    const deleteCache = vi.fn().mockResolvedValue(true);
    vi.stubGlobal("caches", { delete: deleteCache });

    await clearApiCache();

    expect(deleteCache).toHaveBeenCalledWith("my-bookmark-api-v1");
  });

  it("handles CLEAR_API_CACHE messages", () => {
    const waitUntil = vi.fn();
    const deleteCache = vi.fn().mockResolvedValue(true);
    vi.stubGlobal("caches", { delete: deleteCache });

    handleMessage({ data: { type: "CLEAR_API_CACHE" }, waitUntil });

    expect(waitUntil).toHaveBeenCalledOnce();
    expect(deleteCache).toHaveBeenCalledWith("my-bookmark-api-v1");
  });

  it("falls back to the last successful bookmarks response when offline", async () => {
    const stored = new Map<string, Response>();
    const cache = {
      match: (request: Request) => stored.get(request.url),
      put: (request: Request, response: Response) => {
        stored.set(request.url, response);
        return Promise.resolve();
      },
    };
    vi.stubGlobal("caches", {
      match: (request: Request) => stored.get(request.url),
      open: () => Promise.resolve(cache),
    });
    const onlineResponse = new Response('{"items":[]}', {
      headers: { "content-type": "application/json" },
      status: 200,
    });
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(onlineResponse)
      .mockRejectedValueOnce(new TypeError("offline"));
    vi.stubGlobal("fetch", fetchMock);

    const request = new Request("https://app.test/api/bookmarks?kind=link");
    await handleFetch(request);
    const offlineResponse = await handleFetch(request);

    await expect(offlineResponse.json()).resolves.toEqual({ items: [] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});
