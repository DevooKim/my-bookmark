// 지도 SDK를 화면 코드에서 분리하는 얇은 어댑터 계약. 테스트에서는 fake로 대체한다.
export type MarkerState = "normal" | "active" | "dim";

export interface MapMarkerView {
  id: string;
  groupId: string;
  lat: number;
  lng: number;
  color: string;
  label: string;
  state: MarkerState;
  // 장소 행 호버처럼 한 마커만 더 크게·앞으로 보여 줄 때
  emphasized: boolean;
}

export interface MapPoint {
  lat: number;
  lng: number;
}

// 점들을 맞출 때 지도 위아래에서 비워 둘 높이(px)
export interface MapFitPadding {
  top: number;
  bottom: number;
}

export interface MapAdapterHandlers {
  onMarkerClick(markerId: string): void;
  onBackgroundClick(): void;
  // 사용자가 지도를 끌기 시작했을 때(모바일에서 하단 시트를 접는 데 쓴다)
  onMapDragStart(): void;
  // 인증 키·서비스 URL 문제로 SDK가 인증에 실패했을 때
  onAuthFailure(): void;
}

export interface MapZoomState {
  canZoomIn: boolean;
  canZoomOut: boolean;
}

export interface MapAdapter {
  setMarkers(markers: readonly MapMarkerView[]): void;
  // padding은 지도 위에 떠 있는 검색 바·하단 시트가 가리는 만큼 넘긴다.
  fitTo(points: readonly MapPoint[], padding?: MapFitPadding): void;
  panTo(point: MapPoint): void;
  // 네이버 로고·저작권 표시를 지도 위쪽(true)이나 기본 아래쪽(false)에 둔다.
  // 모바일에서는 아래쪽을 하단 시트가 덮으므로 위쪽으로 옮긴다.
  setControlsAtTop(top: boolean): void;
  // 컨테이너 크기가 바뀌었음을 SDK에 알려 타일이 비지 않게 한다.
  resize(): void;
  // 현재 줌에서 ±1(애니메이션). 최소·최대 줌을 넘지 않는다.
  zoomIn(): void;
  zoomOut(): void;
  // 즉시 현재 상태로 한 번 호출하고 이후 줌이 바뀔 때마다 호출한다. 반환값은 구독 해제.
  subscribeZoom(listener: (state: MapZoomState) => void): () => void;
  destroy(): void;
}

// SDK 로드에 실패하면 reject한다.
export type MapAdapterFactory = (
  container: HTMLElement,
  handlers: MapAdapterHandlers,
) => Promise<MapAdapter>;

// 같은 게시물의 마커는 같은 색이다. 색은 전체 목록 기준 순서로 고정해 검색 전후로
// 바뀌지 않는다.
export const GROUP_COLORS = [
  "#dc2626",
  "#ea580c",
  "#d97706",
  "#16a34a",
  "#0d9488",
  "#2563eb",
  "#7c3aed",
  "#db2777",
  "#0891b2",
  "#65a30d",
] as const;

export function groupColor(index: number): string {
  return GROUP_COLORS[index % GROUP_COLORS.length] ?? GROUP_COLORS[0];
}
