import type {
  MapAdapter,
  MapAdapterFactory,
  MapMarkerView,
} from "./map-adapter";
import { MOBILE_QUERY } from "./use-media-query";

// 네이버 지도 JavaScript API v3. 스크립트 URL과 인증 파라미터(ncpKeyId)는 공식 문서
// (https://navermaps.github.io/maps.js.ncp/)의 현행 형식이다. 과거 이름은 ncpClientId.
const SDK_URL = "https://oapi.map.naver.com/openapi/v3/maps.js";
const MARKER_SIZE = 28;
const FIT_PADDING = 56;
const SINGLE_POINT_ZOOM = 16;

// 로고·저작권 표시 위치(약관상 항상 보여야 한다). 기본은 저작권 좌하단·로고 우하단이고,
// 하단 시트가 아래쪽을 덮는 모바일에서는 검색 바 위 좌우 모서리로 옮긴다.
function controlPositions(top: boolean) {
  return {
    logoControlOptions: {
      position: top
        ? naver.maps.Position.TOP_RIGHT
        : naver.maps.Position.BOTTOM_RIGHT,
    },
    mapDataControlOptions: {
      position: top
        ? naver.maps.Position.TOP_LEFT
        : naver.maps.Position.BOTTOM_LEFT,
    },
  };
}

declare global {
  interface Window {
    // SDK가 인증 실패 시 호출하는 전역 콜백
    navermap_authFailure?: (() => void) | undefined;
  }
}

let sdkPromise: Promise<void> | null = null;

export function loadNaverMapsSdk(clientId: string): Promise<void> {
  if (typeof naver !== "undefined" && naver.maps) {
    return Promise.resolve();
  }
  if (!sdkPromise) {
    sdkPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = `${SDK_URL}?ncpKeyId=${encodeURIComponent(clientId)}`;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        sdkPromise = null;
        reject(new Error("네이버 지도 SDK를 불러오지 못했습니다"));
      };
      document.head.append(script);
    });
  }
  return sdkPromise;
}

function markerContent(view: MapMarkerView): HTMLElement {
  const element = document.createElement("div");
  element.textContent = view.label;
  const active = view.state === "active";
  element.style.cssText = [
    `width:${MARKER_SIZE}px`,
    `height:${MARKER_SIZE}px`,
    "border-radius:9999px",
    `background:${view.color}`,
    "color:#fff",
    "font:700 12px/1 system-ui,sans-serif",
    "display:flex",
    "align-items:center",
    "justify-content:center",
    `border:${active ? 3 : 2}px solid #fff`,
    `box-shadow:0 1px 4px rgb(0 0 0/${active ? 0.55 : 0.35})`,
    `opacity:${view.state === "dim" ? 0.35 : 1}`,
    `transform:scale(${view.emphasized ? 1.6 : active ? 1.25 : 1})`,
    "cursor:pointer",
  ].join(";");
  return element;
}

function zIndexFor(view: MapMarkerView): number {
  if (view.emphasized) {
    return 2000;
  }
  if (view.state === "active") {
    return 1000;
  }
  return view.state === "dim" ? 1 : 10;
}

export function createNaverMapAdapterFactory(
  clientId: string,
): MapAdapterFactory {
  return async (container, handlers) => {
    // 인증에 실패하면 SDK가 naver.maps를 null로 비우므로 이후 SDK 호출은 모두 예외를 던진다.
    let authFailed = false;
    const handleAuthFailure = () => {
      authFailed = true;
      handlers.onAuthFailure();
    };
    window.navermap_authFailure = handleAuthFailure;
    await loadNaverMapsSdk(clientId);

    const map = new naver.maps.Map(container, {
      center: new naver.maps.LatLng(37.5665, 126.978),
      zoom: 11,
      // 줌은 앱 자체 버튼으로 대체한다. 로고·저작권(logoControl, mapDataControl)은
      // 약관상 기본값(표시)을 유지한다.
      zoomControl: false,
      scaleControl: false,
      ...controlPositions(
        typeof window.matchMedia === "function" &&
          window.matchMedia(MOBILE_QUERY).matches,
      ),
    });
    const markers = new Map<string, naver.maps.Marker>();
    const signatures = new Map<string, string>();
    const listeners: naver.maps.MapEventListener[] = [
      naver.maps.Event.addListener(map, "click", () =>
        handlers.onBackgroundClick(),
      ),
      naver.maps.Event.addListener(map, "dragstart", () =>
        handlers.onMapDragStart(),
      ),
    ];

    const adapter: MapAdapter = {
      setMarkers(views) {
        const nextIds = new Set(views.map((view) => view.id));
        for (const [id, marker] of markers) {
          if (!nextIds.has(id)) {
            marker.setMap(null);
            markers.delete(id);
            signatures.delete(id);
          }
        }
        for (const view of views) {
          const signature = `${view.color}|${view.label}|${view.state}|${view.emphasized}|${view.lat}|${view.lng}`;
          const icon = {
            content: markerContent(view),
            anchor: new naver.maps.Point(MARKER_SIZE / 2, MARKER_SIZE / 2),
          };
          const existing = markers.get(view.id);
          if (!existing) {
            const marker = new naver.maps.Marker({
              map,
              position: new naver.maps.LatLng(view.lat, view.lng),
              icon,
              zIndex: zIndexFor(view),
            });
            listeners.push(
              naver.maps.Event.addListener(marker, "click", () =>
                handlers.onMarkerClick(view.id),
              ),
            );
            markers.set(view.id, marker);
          } else if (signatures.get(view.id) !== signature) {
            existing.setIcon(icon);
            existing.setPosition(new naver.maps.LatLng(view.lat, view.lng));
            existing.setZIndex(zIndexFor(view));
          }
          signatures.set(view.id, signature);
        }
      },
      fitTo(points, padding) {
        const first = points[0];
        if (!first) {
          return;
        }
        let south = first.lat;
        let north = first.lat;
        let west = first.lng;
        let east = first.lng;
        for (const point of points) {
          south = Math.min(south, point.lat);
          north = Math.max(north, point.lat);
          west = Math.min(west, point.lng);
          east = Math.max(east, point.lng);
        }
        const bounds = new naver.maps.LatLngBounds(
          new naver.maps.LatLng(south, west),
          new naver.maps.LatLng(north, east),
        );
        map.fitBounds(bounds, {
          top: FIT_PADDING,
          right: FIT_PADDING,
          bottom: FIT_PADDING,
          left: FIT_PADDING,
          maxZoom: south === north && west === east ? SINGLE_POINT_ZOOM : 17,
        });
        if (!padding) {
          return;
        }
        // fitBounds에 큰 여백을 주면 줌을 낮출 때 여백도 함께 줄어 점이 다시 가려진다. 지도
        // 전체에 맞춘 상태에서 남은 영역에 들어올 만큼 줌을 낮추고 그 가운데로 민다.
        const { width, height } = map.getSize();
        const projection = map.getProjection();
        const southWest = projection.fromCoordToOffset(bounds.getSW());
        const northEast = projection.fromCoordToOffset(bounds.getNE());
        const excess = Math.max(
          (northEast.x - southWest.x) / (width - 2 * FIT_PADDING),
          (southWest.y - northEast.y) /
            Math.max(MARKER_SIZE, height - padding.top - padding.bottom),
        );
        if (excess > 1) {
          map.setZoom(
            Math.max(
              map.getMinZoom(),
              map.getZoom() - Math.ceil(Math.log2(excess)),
            ),
          );
        }
        map.panBy(new naver.maps.Point(0, (padding.bottom - padding.top) / 2));
      },
      setControlsAtTop(top) {
        map.setOptions(controlPositions(top));
      },
      resize() {
        map.autoResize();
      },
      panTo(point) {
        map.panTo(new naver.maps.LatLng(point.lat, point.lng));
      },
      zoomIn() {
        map.setZoom(Math.min(map.getZoom() + 1, map.getMaxZoom()), true);
      },
      zoomOut() {
        map.setZoom(Math.max(map.getZoom() - 1, map.getMinZoom()), true);
      },
      subscribeZoom(listener) {
        const emit = () => {
          const zoom = map.getZoom();
          listener({
            canZoomIn: zoom < map.getMaxZoom(),
            canZoomOut: zoom > map.getMinZoom(),
          });
        };
        const zoomListener = naver.maps.Event.addListener(
          map,
          "zoom_changed",
          emit,
        );
        emit();
        return () => {
          if (!authFailed) {
            naver.maps.Event.removeListener(zoomListener);
          }
        };
      },
      destroy() {
        // 그사이 새 지도가 등록한 콜백은 지우지 않는다.
        if (window.navermap_authFailure === handleAuthFailure) {
          window.navermap_authFailure = undefined;
        }
        if (authFailed) {
          return;
        }
        naver.maps.Event.removeListener(listeners);
        for (const marker of markers.values()) {
          marker.setMap(null);
        }
        markers.clear();
        signatures.clear();
        map.destroy();
      },
    };
    return adapter;
  };
}
