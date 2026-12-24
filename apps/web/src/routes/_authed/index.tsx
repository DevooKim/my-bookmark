import {
  type Bookmark,
  bookmarkListQuerySchema,
  shareUrlItemSchema,
} from "@my-bookmark/shared";
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import {
  useWindowVirtualizer,
  type VirtualItem,
} from "@tanstack/react-virtual";
import {
  BookmarkPlus,
  Clock,
  Copy,
  Edit,
  MoreVertical,
  Plus,
  RefreshCcw,
  SearchX,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  Fragment,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import {
  deleteBookmark,
  listBookmarks,
  listCategories,
  recategorizeBookmark,
} from "../../lib/api-client";
import {
  consumeBookmarkDialogRequest,
  OPEN_BOOKMARK_DIALOG_EVENT,
} from "../../lib/bookmark-dialog";
import { formatElapsed } from "../../lib/datetime";
import { MOBILE_QUERY, useMediaQuery } from "../../lib/use-media-query";
import { BookmarkMetadata } from "./-components/bookmark-metadata";
import { BookmarkPlaces } from "./-components/bookmark-places";
import { Chip } from "./-components/chip";
import { Dialog } from "./-components/dialog";
import { LoadError } from "./-components/load-error";
import { SearchField } from "./-components/search-field";

const BookmarkDialog = lazy(() =>
  import("./-components/bookmark-dialogs").then((module) => ({
    default: module.BookmarkDialog,
  })),
);
const EditBookmarkDialog = lazy(() =>
  import("./-components/bookmark-dialogs").then((module) => ({
    default: module.EditBookmarkDialog,
  })),
);
const ReminderDialog = lazy(() =>
  import("./-components/bookmark-dialogs").then((module) => ({
    default: module.ReminderDialog,
  })),
);

// 필터를 URL에 두어 이미지 상세에 다녀와도 보던 목록으로 돌아온다. add는 공유 시트가 넘긴
// 링크다. 잘못된 값은 무시한다.
const homeSearchSchema = bookmarkListQuerySchema
  .pick({ categoryId: true, kind: true, q: true })
  .extend({ add: shareUrlItemSchema.shape.item.optional() })
  .catch({});

export const Route = createFileRoute("/_authed/")({
  validateSearch: (search) => homeSearchSchema.parse(search),
  component: HomeRoute,
});

function HomeRoute() {
  const { add, ...filters } = Route.useSearch();
  const navigate = Route.useNavigate();
  const handleFiltersChange = useCallback(
    (search: BookmarkFilters) => {
      void navigate({ search, replace: true });
    },
    [navigate],
  );
  return (
    <HomePage
      filters={filters}
      onFiltersChange={handleFiltersChange}
      sharedUrl={add}
    />
  );
}

export interface BookmarkFilters {
  categoryId?: string | undefined;
  kind?: Bookmark["kind"] | undefined;
  q?: string | undefined;
}

const KIND_FILTERS = [
  { kind: "link", label: "링크" },
  { kind: "image", label: "이미지" },
] as const;

// 상세에서 돌아올 때 라우터가 스크롤을 제자리로 되돌리려면 지난번에 잰 카드 높이가 필요하다.
let measuredRows: VirtualItem[] = [];

export function HomePage({
  filters,
  onFiltersChange,
  sharedUrl,
}: {
  filters: BookmarkFilters;
  onFiltersChange: (filters: BookmarkFilters) => void;
  sharedUrl?: string | undefined;
}) {
  const queryClient = useQueryClient();
  const { categoryId, kind, q = "" } = filters;
  const [search, setSearch] = useState(q);
  const committedSearch = useRef(q);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editing, setEditing] = useState<Bookmark | null>(null);
  const [reminderTarget, setReminderTarget] = useState<Bookmark | null>(null);
  const filterRowRef = useRef<HTMLFieldSetElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  // 입력값은 로컬에 두고 300ms 뒤 URL에 반영한다(입력칸을 URL에 바로 묶으면 한글 조합이 끊긴다).
  useEffect(() => {
    const next = search.trim();
    if (next === committedSearch.current) {
      return;
    }
    const handle = window.setTimeout(() => {
      committedSearch.current = next;
      onFiltersChange({ categoryId, kind, q: next || undefined });
    }, 300);
    return () => window.clearTimeout(handle);
  }, [search, categoryId, kind, onFiltersChange]);

  // 라이브러리 탭을 다시 누르는 등 URL이 밖에서 바뀌면 입력칸을 맞춘다.
  useEffect(() => {
    if (q !== committedSearch.current) {
      committedSearch.current = q;
      setSearch(q);
    }
  }, [q]);

  function replaceFilters(next: BookmarkFilters) {
    committedSearch.current = next.q ?? "";
    setSearch(next.q ?? "");
    onFiltersChange(next);
  }

  useEffect(() => {
    const openDialog = () => {
      consumeBookmarkDialogRequest();
      setIsAddOpen(true);
    };
    window.addEventListener(OPEN_BOOKMARK_DIALOG_EVENT, openDialog);
    if (consumeBookmarkDialogRequest()) {
      setIsAddOpen(true);
    }
    return () =>
      window.removeEventListener(OPEN_BOOKMARK_DIALOG_EVENT, openDialog);
  }, []);

  const categoriesQuery = useQuery({
    queryKey: ["categories"],
    queryFn: listCategories,
  });

  const bookmarksQuery = useInfiniteQuery({
    queryKey: ["bookmarks", { categoryId, kind, q }],
    queryFn: ({ pageParam }) => {
      const params: {
        categoryId?: string;
        kind?: Bookmark["kind"];
        q?: string;
        cursor?: string;
      } = {};
      if (categoryId) {
        params.categoryId = categoryId;
      }
      if (q) {
        params.q = q;
      }
      if (kind) {
        params.kind = kind;
      }
      if (pageParam) {
        params.cursor = pageParam;
      }
      return listBookmarks(params);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    // 필터를 바꿀 때 목록이 비었다가 다시 차며 깜빡이지 않게 한다.
    placeholderData: keepPreviousData,
    refetchInterval: (query) => {
      const hasPending = query.state.data?.pages.some((page) =>
        page.items.some((bookmark) => bookmark.aiStatus === "pending"),
      );
      return hasPending ? 5000 : false;
    },
  });

  // 지금 고른 필터의 결과를 아직 받지 못했다. 이전 필터의 목록이 대신 보이는 중일 수 있다.
  const isWaiting =
    bookmarksQuery.isPending || bookmarksQuery.isPlaceholderData;
  // 오프라인이면 요청이 실패하지 않고 멈춰 있으므로(paused) 이전 목록을 계속 보여 주지 않는다.
  const isUnavailable =
    bookmarksQuery.isError ||
    (isWaiting && bookmarksQuery.fetchStatus === "paused");
  const pages =
    isWaiting && isUnavailable ? undefined : bookmarksQuery.data?.pages;
  const bookmarks = useMemo(
    () => pages?.flatMap((page) => page.items) ?? [],
    [pages],
  );

  // AI 분석이 끝날 때마다 카테고리별 개수와 장소가 바뀐다. 비어 있던 카테고리는 이때 칩으로
  // 나타난다.
  const pendingCount = bookmarks.filter(
    ({ aiStatus }) => aiStatus === "pending",
  ).length;
  useEffect(() => {
    if (pendingCount === 0) {
      return;
    }
    return () => {
      void queryClient.invalidateQueries({ queryKey: ["categories"] });
      void queryClient.invalidateQueries({ queryKey: ["places"] });
    };
  }, [pendingCount, queryClient]);

  const virtualizer = useWindowVirtualizer({
    count: bookmarks.length,
    estimateSize: () => 180,
    initialMeasurementsCache: measuredRows,
    overscan: 8,
    scrollMargin: listRef.current?.offsetTop ?? 0,
    getItemKey: (index) => bookmarks[index]?.id ?? index,
  });

  useEffect(
    () => () => {
      measuredRows = virtualizer.takeSnapshot();
    },
    [virtualizer],
  );

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || !bookmarksQuery.hasNextPage) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          void bookmarksQuery.fetchNextPage();
        }
      },
      // 끝에 닿아 멈추기 전에 다음 묶음을 미리 받는다.
      { rootMargin: "800px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [bookmarksQuery.hasNextPage, bookmarksQuery.fetchNextPage]);

  const deleteMutation = useMutation({
    mutationFn: deleteBookmark,
    onSuccess: () => {
      toast.success("북마크를 삭제했어요");
      void queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      void queryClient.invalidateQueries({ queryKey: ["places"] });
      void queryClient.invalidateQueries({ queryKey: ["categories"] });
      void queryClient.invalidateQueries({ queryKey: ["reminders"] });
    },
    onError: () => toast.error("삭제하지 못했어요"),
  });

  const recategorizeMutation = useMutation({
    mutationFn: recategorizeBookmark,
    onSuccess: () => {
      toast.success("AI 분류를 다시 시작했어요");
      void queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      void queryClient.invalidateQueries({ queryKey: ["places"] });
    },
    onError: () => toast.error("AI 분류를 시작하지 못했어요"),
  });

  const categories = categoriesQuery.data?.items ?? [];
  const isFiltered = Boolean(categoryId || kind || q);

  // 고른 카테고리가 가로 스크롤 밖에 있으면 가운데로 민다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 고른 칩이나 칩 개수가 바뀔 때만 맞춘다.
  useEffect(() => {
    const row = filterRowRef.current;
    const chip = Array.from(
      row?.querySelectorAll('[aria-pressed="true"]') ?? [],
    ).at(-1);
    if (row && chip) {
      const rowBox = row.getBoundingClientRect();
      const chipBox = chip.getBoundingClientRect();
      row.scrollLeft +=
        chipBox.left - rowBox.left - (rowBox.width - chipBox.width) / 2;
    }
  }, [categoryId, categories.length]);

  return (
    <main className="page-stack">
      <section className="flex flex-col gap-3">
        <SearchField
          label="북마크 검색"
          onChange={setSearch}
          placeholder="제목, 설명, 태그 검색"
          value={search}
        />

        <fieldset className="chip-row" ref={filterRowRef}>
          <legend className="sr-only">북마크 필터</legend>
          <Chip
            active={!kind && !categoryId}
            onClick={() => onFiltersChange({ q: filters.q })}
          >
            전체
          </Chip>
          {KIND_FILTERS.map((option) => (
            <Chip
              active={kind === option.kind}
              key={option.kind}
              onClick={() =>
                onFiltersChange({
                  ...filters,
                  kind: kind === option.kind ? undefined : option.kind,
                })
              }
            >
              {option.label}
            </Chip>
          ))}
          <span aria-hidden="true" className="chip-divider" />
          {[
            { id: "none", name: "미분류", bookmarkCount: undefined },
            // 비어 있는 카테고리는 골라도 볼 것이 없어 숨긴다(관리는 설정에서 한다).
            ...categories.filter(
              ({ id, bookmarkCount }) =>
                bookmarkCount !== 0 || id === categoryId,
            ),
          ].map(({ id, name, bookmarkCount }) => (
            <Chip
              active={categoryId === id}
              key={id}
              onClick={() =>
                onFiltersChange({
                  ...filters,
                  categoryId: categoryId === id ? undefined : id,
                })
              }
            >
              {name}
              {bookmarkCount === undefined ? null : (
                <span className="ml-1.5 font-normal tabular-nums">
                  {bookmarkCount}
                </span>
              )}
            </Chip>
          ))}
        </fieldset>
      </section>

      <button
        aria-label="북마크 추가"
        className="fixed bottom-6 right-6 z-30 hidden h-14 w-14 items-center justify-center rounded-full bg-blue-600 text-white shadow-lg transition hover:bg-blue-700 sm:inline-flex dark:bg-blue-500 dark:hover:bg-blue-400"
        onClick={() => setIsAddOpen(true)}
        type="button"
      >
        <Plus className="h-6 w-6" />
      </button>

      <section
        aria-busy={isWaiting && !isUnavailable}
        aria-label="북마크 목록"
        className={isWaiting && bookmarks.length > 0 ? "opacity-60" : undefined}
      >
        <div
          className="relative"
          ref={listRef}
          style={{ height: virtualizer.getTotalSize() }}
        >
          {virtualizer.getVirtualItems().map((virtualItem) => {
            const bookmark = bookmarks[virtualItem.index];
            if (!bookmark) {
              return null;
            }
            return (
              <div
                className="virtual-bookmark-row absolute left-0 top-0 w-full pb-3 focus-within:z-10"
                data-index={virtualItem.index}
                key={virtualItem.key}
                ref={virtualizer.measureElement}
                style={{
                  transform: `translateY(${virtualItem.start - virtualizer.options.scrollMargin}px)`,
                }}
              >
                <BookmarkCard
                  bookmark={bookmark}
                  categoryName={
                    categories.find(({ id }) => id === bookmark.categoryId)
                      ?.name ?? "미분류"
                  }
                  onDelete={() => {
                    if (
                      window.confirm(
                        "이 북마크를 삭제할까요? 되돌릴 수 없어요.",
                      )
                    ) {
                      deleteMutation.mutate(bookmark.id);
                    }
                  }}
                  onEdit={() => setEditing(bookmark)}
                  onRecategorize={() =>
                    recategorizeMutation.mutate(bookmark.id)
                  }
                  onSetReminder={() => setReminderTarget(bookmark)}
                  onTagSearch={setSearch}
                />
              </div>
            );
          })}
        </div>

        {bookmarks.length > 0 ? null : isUnavailable ? (
          <LoadError
            onRetry={() => void bookmarksQuery.refetch()}
            title="북마크를 불러오지 못했어요"
          />
        ) : isWaiting ? (
          <ListSkeleton />
        ) : (
          <div className="empty-state">
            {isFiltered ? (
              <>
                <SearchX className="mx-auto h-10 w-10 text-secondary" />
                <p className="mt-4 text-lg font-semibold">
                  조건에 맞는 북마크가 없어요
                </p>
                <button
                  className="btn-secondary mt-4"
                  onClick={() => replaceFilters({})}
                  type="button"
                >
                  전체 보기
                </button>
              </>
            ) : (
              <>
                <BookmarkPlus className="mx-auto h-10 w-10 text-link" />
                <p className="mt-4 text-lg font-semibold">
                  첫 링크를 담아보세요
                </p>
                <p className="mt-1 text-sm text-secondary">
                  AI가 제목과 분류를 정리해 드립니다.
                </p>
                <button
                  aria-label="북마크 추가"
                  className="btn-primary mt-4"
                  onClick={() => setIsAddOpen(true)}
                  type="button"
                >
                  <Plus className="h-4 w-4" /> 추가
                </button>
              </>
            )}
          </div>
        )}

        <div ref={loadMoreRef} />
        {bookmarksQuery.hasNextPage ? (
          <button
            className="btn-secondary mx-auto mt-3 flex!"
            disabled={bookmarksQuery.isFetchingNextPage}
            onClick={() => bookmarksQuery.fetchNextPage()}
            type="button"
          >
            {bookmarksQuery.isFetchingNextPage ? "불러오는 중…" : "더 보기"}
          </button>
        ) : null}
      </section>

      <Suspense fallback={null}>
        {isAddOpen || sharedUrl ? (
          <BookmarkDialog
            categories={categories}
            initialUrl={sharedUrl}
            onClose={() => {
              setIsAddOpen(false);
              if (sharedUrl) {
                onFiltersChange(filters);
              }
            }}
            onShowExisting={(url) => replaceFilters({ q: url })}
          />
        ) : null}
        {editing ? (
          <EditBookmarkDialog
            bookmark={editing}
            categories={categories}
            onClose={() => setEditing(null)}
          />
        ) : null}
        {reminderTarget ? (
          <ReminderDialog
            bookmark={reminderTarget}
            onClose={() => setReminderTarget(null)}
          />
        ) : null}
      </Suspense>
    </main>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-3" role="status">
      <span className="sr-only">북마크를 불러오는 중</span>
      {["a", "b", "c", "d"].map((key) => (
        <div className="bookmark-card flex gap-3" key={key}>
          <div className="skeleton h-8 w-8 shrink-0" />
          <div className="flex-1 space-y-2.5 py-1">
            <div className="skeleton h-4 w-3/4" />
            <div className="skeleton h-3" />
            <div className="skeleton h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

function BookmarkCard({
  bookmark,
  categoryName,
  onDelete,
  onEdit,
  onRecategorize,
  onSetReminder,
  onTagSearch,
}: {
  bookmark: Bookmark;
  categoryName: string;
  onDelete: () => void;
  onEdit: () => void;
  onRecategorize: () => void;
  onSetReminder: () => void;
  onTagSearch: (tag: string) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // 휴대폰에서는 카드 옆 팝오버가 하단 탭 바에 가려지므로 하단 시트로 연다.
  const isSheet = useMediaQuery(MOBILE_QUERY);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const hostname =
    bookmark.kind === "link" ? new URL(bookmark.url).hostname : null;
  const title =
    bookmark.title ??
    (bookmark.kind === "link"
      ? (hostname ?? "제목 없는 링크")
      : (bookmark.image.filename ?? "분석 중인 이미지"));

  useEffect(() => {
    if (!menuOpen || isSheet) {
      return;
    }

    const dismissOutside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || !menuRef.current?.contains(target)) {
        setMenuOpen(false);
      }
    };
    const dismissWithEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuTriggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissWithEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissWithEscape);
    };
  }, [menuOpen, isSheet]);

  const runMenuAction = (action: () => void) => {
    setMenuOpen(false);
    menuTriggerRef.current?.focus();
    action();
  };

  const menuItems = (
    <>
      <button
        className="menu-item"
        onClick={() => runMenuAction(onEdit)}
        type="button"
      >
        <Edit className="h-4 w-4" /> 편집
      </button>
      <button
        className="menu-item"
        onClick={() => runMenuAction(onSetReminder)}
        type="button"
      >
        <Clock className="h-4 w-4" /> 리마인더
      </button>
      {bookmark.kind === "link" ? (
        <button
          className="menu-item"
          onClick={() =>
            runMenuAction(() => void copyBookmarkLink(bookmark.url))
          }
          type="button"
        >
          <Copy className="h-4 w-4" /> 링크 복사
        </button>
      ) : null}
      {bookmark.aiStatus !== "pending" ? (
        <button
          className="menu-item"
          onClick={() =>
            runMenuAction(() => {
              if (
                window.confirm(
                  "AI가 제목, 요약, 태그, 카테고리와 자동 메타데이터를 다시 생성합니다. 계속할까요?",
                )
              ) {
                onRecategorize();
              }
            })
          }
          type="button"
        >
          <Sparkles className="h-4 w-4" /> AI 재분류
        </button>
      ) : null}
      <button
        className="menu-item text-danger"
        onClick={() => runMenuAction(onDelete)}
        type="button"
      >
        <Trash2 className="h-4 w-4" /> 삭제
      </button>
    </>
  );

  return (
    // 휴대폰: 썸네일 옆에는 제목·요약만 두고 나머지는 카드 전체 폭을 쓴다.
    <article className="bookmark-card grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
      <div className="sm:row-span-2">
        {bookmark.kind === "image" ? (
          <BookmarkThumbnail alt={title} src={bookmark.image.thumbnailUrl} />
        ) : (
          <img
            alt=""
            className="mt-1 h-8 w-8 rounded-lg bg-zinc-100"
            loading="lazy"
            src={
              bookmark.faviconUrl ??
              `https://www.google.com/s2/favicons?domain=${hostname}&sz=64`
            }
          />
        )}
      </div>
      <div>
        <h2 className="line-clamp-2 pr-9 text-[1.02rem] font-semibold leading-snug tracking-[-0.01em]">
          {bookmark.kind === "image" ? (
            <Link
              className="card-link hover:text-link"
              params={{ id: bookmark.id }}
              to="/images/$id"
            >
              {title}
            </Link>
          ) : (
            <a
              className="card-link hover:text-link"
              href={bookmark.url}
              rel="noreferrer"
              target="_blank"
            >
              {title}
            </a>
          )}
        </h2>
        {bookmark.description ? (
          <p className="mt-1 line-clamp-2 text-sm text-zinc-600 sm:line-clamp-3 dark:text-zinc-300">
            {bookmark.description}
          </p>
        ) : bookmark.kind === "link" && !bookmark.title ? (
          // 제목이 아직 없으면 어떤 링크인지 주소로 알아볼 수 있게 한다.
          <p className="mt-1 truncate text-sm text-secondary">{bookmark.url}</p>
        ) : null}
      </div>
      <div className="col-span-2 mt-2.5 flex flex-col items-start gap-2 sm:col-span-1 sm:col-start-2">
        <BookmarkMetadata compact metadata={bookmark.metadata} />
        <BookmarkPlaces
          bookmarkId={bookmark.id}
          collapsible
          places={bookmark.places}
        />
        <p className="max-w-full truncate text-sm text-secondary">
          {[
            hostname?.replace(/^www\./, "") ?? "이미지",
            categoryName,
            formatElapsed(new Date(bookmark.createdAt)),
          ].join(" · ")}
        </p>
        {bookmark.tags.length > 0 ? (
          <div className="flex flex-wrap gap-1 sm:gap-1.5">
            {bookmark.tags.map((tag) => (
              <Fragment key={tag}>
                <span
                  className="inline-flex items-center rounded-full bg-zinc-100 px-2 py-0.5 text-[0.6875rem] leading-4 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300 sm:hidden"
                  data-testid={`mobile-tag-${tag}`}
                >
                  {tag}
                </span>
                <button
                  aria-label={`${tag} 태그 검색`}
                  className="hidden min-h-7 items-center rounded-full bg-zinc-100 px-2.5 text-xs text-zinc-600 hover:text-zinc-900 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:text-zinc-100 sm:inline-flex"
                  onClick={() => onTagSearch(tag)}
                  type="button"
                >
                  {tag}
                </button>
              </Fragment>
            ))}
          </div>
        ) : null}
        {bookmark.aiStatus === "pending" ? (
          <span className="inline-flex rounded-full bg-blue-50 px-2.5 py-1 text-xs text-blue-700 dark:bg-blue-950 dark:text-blue-200">
            AI 분석 중…
          </span>
        ) : null}
        {bookmark.aiStatus === "failed" ? (
          <button
            className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-red-50 px-3 text-xs font-medium text-red-700 dark:bg-red-950 dark:text-red-200"
            onClick={onRecategorize}
            type="button"
          >
            <RefreshCcw aria-hidden="true" className="h-3.5 w-3.5" />
            AI 분류 실패 · 다시 시도
          </button>
        ) : null}
      </div>
      <div
        className="absolute right-1.5 top-1.5 z-10 sm:right-3 sm:top-3"
        ref={menuRef}
      >
        <button
          aria-controls={`bookmark-menu-${bookmark.id}`}
          aria-expanded={menuOpen}
          aria-label="북마크 메뉴"
          className="icon-button"
          onClick={() => setMenuOpen((open) => !open)}
          ref={menuTriggerRef}
          type="button"
        >
          <MoreVertical className="h-4 w-4" />
        </button>
        {menuOpen && !isSheet ? (
          <div className="popover-surface" id={`bookmark-menu-${bookmark.id}`}>
            {menuItems}
          </div>
        ) : null}
        {menuOpen && isSheet ? (
          <Dialog onClose={() => setMenuOpen(false)} title={title}>
            <div id={`bookmark-menu-${bookmark.id}`}>{menuItems}</div>
          </Dialog>
        ) : null}
      </div>
    </article>
  );
}

async function copyBookmarkLink(url: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(url);
    toast.success("링크를 복사했어요");
  } catch {
    toast.error("링크를 복사하지 못했어요");
  }
}

// Thumbnails are short-lived signed URLs; a list restored from IndexedDB can
// carry expired ones until the background refetch swaps in fresh URLs.
function BookmarkThumbnail({ alt, src }: { alt: string; src: string | null }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const className = "h-20 w-20 shrink-0 rounded-xl bg-zinc-100";
  if (!src || failedSrc === src) {
    return <div aria-hidden="true" className={className} />;
  }
  return (
    <img
      alt={alt}
      className={`${className} object-cover`}
      loading="lazy"
      onError={() => setFailedSrc(src)}
      src={src}
    />
  );
}
