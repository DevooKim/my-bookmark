import { uuidSchema } from "@my-bookmark/shared";
import { useQuery } from "@tanstack/react-query";
import {
  createFileRoute,
  useNavigate,
  useRouter,
} from "@tanstack/react-router";
import { useCallback } from "react";
import { z } from "zod";
import { listPlaceGroups } from "../../lib/api-client";
import { browserNaverMapEnv, openNaverMap } from "../../lib/naver-map-link";
import { createNaverMapAdapterFactory } from "../../lib/naver-maps";
import { PlaceMapScreen } from "./-components/place-map-screen";

declare module "@tanstack/react-router" {
  interface HistoryState {
    // 지도 목록에서 게시물을 골라 쌓은 기록. 바로 앞 기록이 그 목록이다.
    fromMapList?: boolean;
  }
}

const mapSearchSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  bookmark: uuidSchema.optional().catch(undefined),
});

// 빌드 시점에 번들에 포함되는 값이다. 없으면 지도 대신 안내 문구를 보여 준다.
const naverMapClientId = import.meta.env.VITE_NAVER_MAP_CLIENT_ID;
const createAdapter = naverMapClientId
  ? createNaverMapAdapterFactory(naverMapClientId)
  : null;

export const Route = createFileRoute("/_authed/map")({
  validateSearch: (search) => mapSearchSchema.parse(search),
  component: MapPage,
});

function MapPage() {
  const { q, bookmark } = Route.useSearch();
  const navigate = useNavigate();
  const router = useRouter();
  const placesQuery = useQuery({
    queryKey: ["places"],
    queryFn: listPlaceGroups,
  });
  const handleQueryChange = useCallback(
    (next: string) => {
      const trimmed = next.trim();
      void navigate({
        to: "/map",
        search: (previous) => ({
          ...previous,
          q: trimmed.length > 0 ? trimmed : undefined,
        }),
        replace: true,
        state: true,
      });
    },
    [navigate],
  );
  // 목록에서 고르면 기록을 하나 쌓아 뒤로 가기(제스처·버튼)가 목록으로 돌아오게 한다.
  // 선택한 채 다른 마커를 누르면 기록을 바꿔치기해, 뒤로 한 번이면 항상 목록이다.
  const handleSelect = useCallback(
    (id: string) => {
      const isSwitching = bookmark !== undefined;
      void navigate({
        to: "/map",
        search: (previous) => ({ ...previous, bookmark: id }),
        replace: isSwitching,
        state: isSwitching ? true : { fromMapList: true },
        resetScroll: false,
      });
    },
    [navigate, bookmark],
  );
  const clearSelection = useCallback(() => {
    void navigate({
      to: "/map",
      search: (previous) => ({ ...previous, bookmark: undefined }),
      replace: true,
      resetScroll: false,
    });
  }, [navigate]);
  // "지도에서 보기"로 바로 들어왔으면 앞 기록이 목록이 아니므로 선택만 지운다.
  const handleBack = useCallback(() => {
    if (router.history.location.state.fromMapList) {
      router.history.back();
    } else {
      clearSelection();
    }
  }, [router, clearSelection]);

  return (
    <main>
      <PlaceMapScreen
        createAdapter={createAdapter}
        groups={placesQuery.data?.items ?? []}
        hasError={placesQuery.isError}
        isFetching={placesQuery.isFetching}
        isLoading={placesQuery.isPending}
        onBack={handleBack}
        onOpenNaverMap={(place) => openNaverMap(place, browserNaverMapEnv())}
        onQueryChange={handleQueryChange}
        onSelect={handleSelect}
        onSelectionLost={clearSelection}
        query={q ?? ""}
        selectedId={bookmark ?? null}
      />
    </main>
  );
}
