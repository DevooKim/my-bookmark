function RouteFallback({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <main className="mx-auto max-w-md px-5 py-16 text-center" role="alert">
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="mt-2 text-sm text-secondary">{description}</p>
      <div className="mt-6 flex justify-center gap-2">
        {children}
        {/* 라우터 상태가 깨졌을 수 있어 일부러 전체 새로 불러오기로 이동한다. */}
        <a className="btn-secondary" href="/">
          라이브러리로
        </a>
      </div>
    </main>
  );
}

export function RouteError() {
  return (
    <RouteFallback
      description="새로고침하면 대부분 해결돼요. 저장한 북마크는 그대로 있어요."
      title="화면을 표시하지 못했어요"
    >
      <button
        className="btn-primary"
        onClick={() => window.location.reload()}
        type="button"
      >
        새로고침
      </button>
    </RouteFallback>
  );
}

export function RouteNotFound() {
  return (
    <RouteFallback
      description="주소가 바뀌었거나 없는 페이지예요."
      title="페이지를 찾지 못했어요"
    />
  );
}
