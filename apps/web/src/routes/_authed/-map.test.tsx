// @vitest-environment jsdom

import type { PlaceGroup } from "@my-bookmark/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listPlaceGroups } from "../../lib/api-client";
import { Route as MapRoute } from "./map";

vi.mock("../../lib/api-client", () => ({ listPlaceGroups: vi.fn() }));
vi.mock("../../lib/naver-maps", () => ({
  createNaverMapAdapterFactory: () => null,
}));

function group(suffix: string, title: string, placeName: string): PlaceGroup {
  return {
    bookmark: {
      id: `00000000-0000-4000-8000-0000000001${suffix}`,
      kind: "link",
      title,
      url: `https://example.com/${suffix}`,
      thumbnailUrl: null,
    },
    places: [
      {
        id: `00000000-0000-4000-8000-0000000002${suffix}`,
        name: placeName,
        locality: null,
        countryCode: "KR",
        lat: 37.5,
        lng: 127,
        address: null,
        mapProvider: "naver",
        mapUrl: "https://map.naver.com/p/search/test",
      },
    ],
  };
}
const cafes = group("01", "서촌 카페", "대오서점");
const ramen = group("02", "대전 라멘", "이키야");

function renderMap(entries: string[]) {
  const root = createRootRoute();
  const home = createRoute({
    getParentRoute: () => root,
    path: "/",
    component: () => <p>라이브러리 화면</p>,
  });
  const authed = createRoute({ getParentRoute: () => root, id: "/_authed" });
  const map = MapRoute.update({
    id: "/map",
    path: "/map",
    getParentRoute: () => authed,
  } as never);
  const history = createMemoryHistory({ initialEntries: entries });
  const router = createRouter({
    routeTree: root.addChildren([home, authed.addChildren([map])]),
    history,
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router as never} />
    </QueryClientProvider>,
  );
  return { history };
}

const list = () => screen.findByRole("list", { name: "게시물 그룹" });
const backButton = () =>
  screen.findByRole("button", { name: "목록으로 돌아가기" });

beforeEach(() => {
  vi.stubGlobal("scrollTo", vi.fn());
  vi.mocked(listPlaceGroups).mockResolvedValue({ items: [cafes, ramen] });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("map selection history", () => {
  it("returns to the list on browser back, then leaves the map", async () => {
    const { history } = renderMap(["/", "/map"]);
    fireEvent.click(await screen.findByRole("button", { name: /서촌 카페/ }));
    await backButton();
    expect(history.location.search).toContain(cafes.bookmark.id);

    act(() => history.back());
    await list();
    expect(history.location.pathname).toBe("/map");

    act(() => history.back());
    expect(await screen.findByText("라이브러리 화면")).toBeTruthy();
  });

  it("goes back with the on-screen button without adding a history entry", async () => {
    const { history } = renderMap(["/", "/map"]);
    fireEvent.click(await screen.findByRole("button", { name: /대전 라멘/ }));
    fireEvent.click(await backButton());
    await list();

    act(() => history.back());
    expect(await screen.findByText("라이브러리 화면")).toBeTruthy();
  });

  it("keeps a changed search when going back to the list", async () => {
    const { history } = renderMap(["/", "/map"]);
    fireEvent.click(await screen.findByRole("button", { name: /서촌 카페/ }));
    await backButton();
    fireEvent.change(screen.getByRole("searchbox"), {
      target: { value: "서촌" },
    });
    await waitFor(() => expect(history.location.search).toContain("q="));

    fireEvent.click(await backButton());
    await list();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /대전 라멘/ })).toBeNull(),
    );
    expect(screen.getByRole("searchbox")).toHaveProperty("value", "서촌");
  });

  it("shows the list when the post was opened directly, and still goes back to where it came from", async () => {
    const { history } = renderMap(["/", `/map?bookmark=${ramen.bookmark.id}`]);
    fireEvent.click(await backButton());
    await list();
    expect(history.location.pathname).toBe("/map");

    act(() => history.back());
    expect(await screen.findByText("라이브러리 화면")).toBeTruthy();
  });
});
