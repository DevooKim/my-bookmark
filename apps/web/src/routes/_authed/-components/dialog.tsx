import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { MOBILE_QUERY, useMediaQuery } from "../../../lib/use-media-query";

// 제목 줄을 이만큼(px) 이상 끌어내리면 시트를 닫는다.
const DISMISS_DRAG_PX = 80;

// 휴대폰에서는 하단 시트, 데스크톱에서는 가운데 창. transform이 걸린 가상 목록 안에서 열어도
// 화면 기준으로 뜨도록 body에 그린다.
export function Dialog({
  title,
  children,
  onClose,
  closeDisabled = false,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  closeDisabled?: boolean;
}) {
  const titleId = useId();
  const isSheet = useMediaQuery(MOBILE_QUERY);
  const scrimRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const isScrimPressed = useRef(false);
  const dragStartY = useRef<number | null>(null);

  useEffect(() => {
    const surface = surfaceRef.current;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // 터치 기기에서 입력칸에 포커스를 주면 키보드가 시트를 가리므로 시트 자체에 둔다.
    const isTouch = window.matchMedia?.("(pointer: coarse)").matches;
    const initialFocus = isTouch
      ? surface
      : (surface?.querySelector<HTMLElement>(
          "input:not([disabled]), select:not([disabled]), textarea:not([disabled])",
        ) ?? surface?.querySelector<HTMLElement>("button:not([disabled])"));
    initialFocus?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  // iOS는 키보드가 떠도 fixed 요소를 줄이지 않아 저장 버튼이 키보드에 가린다. 배경은 화면
  // 전체에 두고, 키보드가 차지한 만큼 안쪽 여백을 줘 시트를 그 위로 올린다.
  useEffect(() => {
    const viewport = window.visualViewport;
    const scrim = scrimRef.current;
    if (!viewport || !scrim) {
      return;
    }
    const fitToViewport = () => {
      // 확대(핀치 줌) 중에는 보이는 영역이 줄어도 시트를 건드리지 않는다.
      if (viewport.scale === 1) {
        const covered =
          scrim.offsetHeight - viewport.offsetTop - viewport.height;
        scrim.style.paddingTop = `${viewport.offsetTop}px`;
        scrim.style.paddingBottom = `${Math.max(0, covered)}px`;
      }
    };
    viewport.addEventListener("resize", fitToViewport);
    viewport.addEventListener("scroll", fitToViewport);
    return () => {
      viewport.removeEventListener("resize", fitToViewport);
      viewport.removeEventListener("scroll", fitToViewport);
    };
  }, []);

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && !closeDisabled) {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") {
      return;
    }

    const focusable = Array.from(
      surfaceRef.current?.querySelectorAll<HTMLElement>(
        "button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]",
      ) ?? [],
    );
    if (focusable.length === 0) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable.at(-1);
    const isAtStart =
      document.activeElement === first ||
      document.activeElement === surfaceRef.current;
    if (event.shiftKey && isAtStart) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  function startDrag(event: React.PointerEvent<HTMLDivElement>) {
    const onButton =
      event.target instanceof Element && event.target.closest("button");
    if (!isSheet || closeDisabled || onButton) {
      return;
    }
    dragStartY.current = event.clientY;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  function moveSheet(offset: number, transition = "none") {
    if (surfaceRef.current) {
      surfaceRef.current.style.transition = transition;
      surfaceRef.current.style.transform = offset
        ? `translateY(${offset}px)`
        : "";
    }
  }

  function endDrag(offset: number) {
    dragStartY.current = null;
    if (offset > DISMISS_DRAG_PX) {
      onClose();
    } else {
      moveSheet(0, "transform 200ms ease-out");
    }
  }

  return createPortal(
    // biome-ignore lint/a11y/useKeyWithClickEvents: 키보드는 Escape와 닫기 버튼이 맡는다.
    // biome-ignore lint/a11y/noStaticElementInteractions: 배경은 조작 대상이 아니라 닫기 지름길이다.
    <div
      className="dialog-scrim"
      onClick={(event) => {
        if (
          isScrimPressed.current &&
          event.target === event.currentTarget &&
          !closeDisabled
        ) {
          onClose();
        }
      }}
      // 여기서 바로 닫으면 이어지는 click이 배경 아래에 있던 카드를 눌러 링크가 열린다.
      onPointerDown={(event) => {
        isScrimPressed.current = event.target === event.currentTarget;
      }}
      ref={scrimRef}
    >
      <div
        aria-labelledby={titleId}
        aria-modal="true"
        className="dialog-surface"
        onKeyDown={handleKeyDown}
        ref={surfaceRef}
        role="dialog"
        tabIndex={-1}
      >
        <div
          className="dialog-header"
          onPointerCancel={() => endDrag(0)}
          onPointerDown={startDrag}
          onPointerMove={(event) => {
            if (dragStartY.current !== null) {
              moveSheet(Math.max(0, event.clientY - dragStartY.current));
            }
          }}
          onPointerUp={(event) => {
            if (dragStartY.current !== null) {
              endDrag(event.clientY - dragStartY.current);
            }
          }}
        >
          <h2
            className="line-clamp-2 min-w-0 text-xl font-bold tracking-tight"
            id={titleId}
          >
            {title}
          </h2>
          <button
            className="-mr-2 min-h-11 shrink-0 rounded-xl px-2 font-medium text-link"
            disabled={closeDisabled}
            onClick={onClose}
            type="button"
          >
            닫기
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
