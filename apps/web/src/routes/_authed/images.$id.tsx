import type { Bookmark, BookmarksResponse } from "@my-bookmark/shared";
import {
  type InfiniteData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  createFileRoute,
  Link,
  useCanGoBack,
  useRouter,
} from "@tanstack/react-router";
import {
  ArrowLeft,
  Clock,
  Download,
  Edit,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import {
  ApiClientError,
  deleteBookmark,
  getBookmark,
  listCategories,
  recategorizeBookmark,
} from "../../lib/api-client";
import {
  EditBookmarkDialog,
  ReminderDialog,
} from "./-components/bookmark-dialogs";
import { BookmarkMetadata } from "./-components/bookmark-metadata";
import { BookmarkPlaces } from "./-components/bookmark-places";
import { LoadError } from "./-components/load-error";

export const Route = createFileRoute("/_authed/images/$id")({
  component: ImageDetailPage,
});

const createdDateFormatter = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "medium",
});

function ImageDetailPage() {
  const { id } = Route.useParams();
  return <ImageDetailPageForId id={id} key={id} />;
}

function ImageDetailPageForId({ id }: { id: string }) {
  const router = useRouter();
  const canGoBack = useCanGoBack();
  const queryClient = useQueryClient();
  const [isEditing, setIsEditing] = useState(false);
  const [isSettingReminder, setIsSettingReminder] = useState(false);
  const [mediaBroken, setMediaBroken] = useState(false);
  const mediaRetryAttempted = useRef(false);
  const resetMediaRecovery = () => {
    mediaRetryAttempted.current = false;
    setMediaBroken(false);
  };
  // 보던 목록(필터·스크롤)으로 돌아간다. 알림으로 바로 연 경우에는 돌아갈 곳이 없다.
  const leave = () => {
    if (canGoBack) {
      router.history.back();
    } else {
      void router.navigate({ to: "/" });
    }
  };
  const bookmarkQuery = useQuery({
    queryKey: ["bookmark", id],
    queryFn: () => getBookmark(id),
    // 목록에서 넘어왔으면 이미 받은 내용으로 바로 그리고 뒤에서 갱신한다. 갱신에 실패해도
    // 보던 내용은 남는다.
    initialDataUpdatedAt: 0,
    initialData: () =>
      queryClient
        .getQueriesData<InfiniteData<BookmarksResponse>>({
          queryKey: ["bookmarks"],
        })
        .flatMap(([, list]) => list?.pages ?? [])
        .flatMap((page) => page.items)
        .find((item) => item.id === id),
    // 삭제된 이미지는 다시 물어도 없다.
    retry: (failureCount, error) =>
      failureCount < 3 &&
      !(error instanceof ApiClientError && error.status === 404),
    refetchInterval: (query) =>
      query.state.data?.aiStatus === "pending" ? 5000 : false,
  });
  const categoriesQuery = useQuery({
    queryKey: ["categories"],
    queryFn: listCategories,
  });
  const recategorizeMutation = useMutation({
    mutationFn: () => recategorizeBookmark(id),
    onSuccess: () => {
      toast.success("AI 분석을 다시 시작했어요");
      void queryClient.invalidateQueries({ queryKey: ["bookmark", id] });
      void queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      void queryClient.invalidateQueries({ queryKey: ["places"] });
    },
    onError: () => toast.error("AI 분석을 시작하지 못했어요"),
  });
  const deleteMutation = useMutation({
    mutationFn: () => deleteBookmark(id),
    onSuccess: () => {
      toast.success("이미지를 삭제했어요");
      void queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      void queryClient.invalidateQueries({ queryKey: ["places"] });
      void queryClient.invalidateQueries({ queryKey: ["categories"] });
      void queryClient.invalidateQueries({ queryKey: ["reminders"] });
      leave();
    },
    onError: () => toast.error("삭제하지 못했어요"),
  });

  if (bookmarkQuery.isLoading) {
    return (
      <p className="py-12 text-center text-secondary" role="status">
        불러오는 중…
      </p>
    );
  }
  const bookmark = bookmarkQuery.data;
  const isMissing =
    bookmarkQuery.error instanceof ApiClientError &&
    bookmarkQuery.error.status === 404;
  if (!bookmark && bookmarkQuery.isError && !isMissing) {
    return (
      <LoadError
        onRetry={() => void bookmarkQuery.refetch()}
        title="이미지를 불러오지 못했어요"
      />
    );
  }
  if (isMissing || bookmark?.kind !== "image") {
    return (
      <main className="py-12 text-center">
        <p className="font-semibold">이미지 항목을 찾지 못했어요.</p>
        <Link className="btn-secondary mt-4" to="/">
          목록으로
        </Link>
      </main>
    );
  }

  const categories = categoriesQuery.data?.items ?? [];
  const categoryName =
    categories.find((category) => category.id === bookmark.categoryId)?.name ??
    null;

  return (
    <>
      <ImageDetailView
        bookmark={bookmark}
        categoryName={categoryName}
        mediaBroken={mediaBroken}
        onBack={leave}
        onDelete={() => {
          if (window.confirm("원본 이미지를 포함해 이 항목을 삭제할까요?")) {
            deleteMutation.mutate();
          }
        }}
        onEdit={() => setIsEditing(true)}
        onMediaError={() => {
          if (mediaRetryAttempted.current) {
            setMediaBroken(true);
            return;
          }
          mediaRetryAttempted.current = true;
          void bookmarkQuery.refetch();
        }}
        onMediaSourceChange={resetMediaRecovery}
        onRecategorize={() => {
          if (
            window.confirm(
              "AI가 제목, 요약, 태그, 카테고리와 자동 메타데이터를 다시 생성합니다. 계속할까요?",
            )
          ) {
            recategorizeMutation.mutate();
          }
        }}
        onSetReminder={() => setIsSettingReminder(true)}
      />
      {isEditing ? (
        <EditBookmarkDialog
          bookmark={bookmark}
          categories={categories}
          onClose={() => {
            setIsEditing(false);
            void queryClient.invalidateQueries({ queryKey: ["bookmark", id] });
          }}
        />
      ) : null}
      {isSettingReminder ? (
        <ReminderDialog
          bookmark={bookmark}
          onClose={() => setIsSettingReminder(false)}
        />
      ) : null}
    </>
  );
}

export function ImageDetailView({
  bookmark,
  categoryName,
  mediaBroken = false,
  onBack,
  onDelete,
  onEdit,
  onMediaError,
  onMediaSourceChange,
  onRecategorize,
  onSetReminder,
}: {
  bookmark: Extract<Bookmark, { kind: "image" }>;
  categoryName: string | null;
  mediaBroken?: boolean;
  onBack: () => void;
  onDelete: () => void;
  onEdit: () => void;
  onMediaError: () => void;
  onMediaSourceChange: () => void;
  onRecategorize: () => void;
  onSetReminder: () => void;
}) {
  const title = bookmark.title ?? bookmark.image.filename ?? "이미지";
  const [showOriginal, setShowOriginal] = useState(false);
  const mediaUrl = showOriginal
    ? bookmark.image.originalUrl
    : bookmark.image.thumbnailUrl;

  function toggleMediaSource() {
    onMediaSourceChange();
    setShowOriginal((current) => !current);
  }

  return (
    <main className="page-stack">
      <header className="flex items-center justify-between gap-3">
        <button
          className="btn-secondary btn-compact"
          onClick={onBack}
          type="button"
        >
          <ArrowLeft className="h-4 w-4" /> <span>뒤로</span>
        </button>
        <div className="flex gap-2">
          <button
            className="btn-secondary btn-compact"
            onClick={onEdit}
            type="button"
          >
            <Edit className="h-4 w-4" /> <span>편집</span>
          </button>
          <button
            className="btn-secondary btn-compact"
            onClick={onSetReminder}
            type="button"
          >
            <Clock className="h-4 w-4" /> <span>리마인더</span>
          </button>
          <button
            className="btn-secondary btn-compact"
            disabled={bookmark.aiStatus === "pending"}
            onClick={onRecategorize}
            type="button"
          >
            <Sparkles className="h-4 w-4" /> <span>AI 재분류</span>
          </button>
          <button
            className="btn-secondary btn-compact text-danger"
            onClick={onDelete}
            type="button"
          >
            <Trash2 className="h-4 w-4" /> <span>삭제</span>
          </button>
        </div>
      </header>

      <section className="overflow-hidden rounded-3xl border border-zinc-200 bg-zinc-950 dark:border-zinc-800">
        {mediaUrl && !mediaBroken ? (
          // 휴대폰에서는 사진 비율대로 줄여 위아래 검은 여백 없이 제목까지 한 화면에 보인다.
          <img
            alt={title}
            className="mx-auto h-auto max-h-[70dvh] w-full object-contain sm:h-[70dvh] sm:max-h-[48rem]"
            height={bookmark.image.height}
            onError={onMediaError}
            src={mediaUrl}
            width={bookmark.image.width}
          />
        ) : (
          <div className="flex min-h-72 items-center justify-center px-6 text-center text-zinc-300">
            {showOriginal
              ? "원본 이미지를 불러오지 못했어요."
              : "미리보기를 불러오지 못했어요."}
          </div>
        )}
      </section>

      <section className="surface space-y-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-secondary">
              이미지 · {categoryName ?? "미분류"}
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">{title}</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            {bookmark.image.originalUrl ? (
              <button
                className="btn-secondary"
                onClick={toggleMediaSource}
                type="button"
              >
                {showOriginal ? "미리보기로 돌아가기" : "원본 보기"}
              </button>
            ) : null}
            {showOriginal && bookmark.image.originalUrl && !mediaBroken ? (
              <a
                className="btn-secondary"
                download={bookmark.image.filename ?? "image"}
                href={bookmark.image.originalUrl}
              >
                <Download className="h-4 w-4" /> 원본 다운로드
              </a>
            ) : null}
          </div>
        </div>
        {bookmark.description ? (
          <p className="leading-7 text-zinc-600 dark:text-zinc-300">
            {bookmark.description}
          </p>
        ) : null}
        <BookmarkMetadata metadata={bookmark.metadata} />
        <BookmarkPlaces bookmarkId={bookmark.id} places={bookmark.places} />
        {bookmark.tags.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {bookmark.tags.map((tag) => (
              <Link className="chip" key={tag} search={{ q: tag }} to="/">
                {tag}
              </Link>
            ))}
          </div>
        ) : null}
        <p className="text-xs text-secondary">
          등록일 {createdDateFormatter.format(new Date(bookmark.createdAt))}
        </p>
      </section>
    </main>
  );
}
