import {
  apiErrorResponseSchema,
  type Bookmark,
  type CategoryWithCount,
  type CreateBookmarkRequest,
  type ReminderRecurrence,
  type ReminderWithBookmark,
} from "@my-bookmark/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { cloneElement, useId, useState } from "react";
import { toast } from "sonner";
import {
  ApiClientError,
  createBookmark,
  createCategory,
  createReminder,
  getBookmark,
  rescheduleReminder,
  updateBookmark,
  updateReminder,
} from "../../../lib/api-client";
import {
  formatSchedule,
  joinDatetimeLocalValue,
  reminderPresets,
  splitDatetimeLocalValue,
  toDatetimeLocalValue,
} from "../../../lib/datetime";
import { extractUrl } from "../../../lib/extract-url";
import {
  BookmarkMetadataEditor,
  metadataRows,
  normalizeMetadataRows,
} from "./bookmark-metadata";
import { Chip } from "./chip";
import { Dialog } from "./dialog";
import { ImageUpload } from "./image-upload";
import { PushOffNotice } from "./push-off-notice";
import { TagInput } from "./tag-input";

const BOOKMARK_MODES = [
  {
    value: "ai",
    label: "AI 자동",
    hint: "AI가 제목, 요약, 태그, 카테고리를 정리해요.",
  },
  {
    value: "manual",
    label: "직접 선택",
    hint: "카테고리를 직접 골라 저장해요.",
  },
  { value: "none", label: "미지정", hint: "분류하지 않고 링크만 저장해요." },
] as const;

function existingBookmarkId(error: ApiClientError): string | null {
  const details = apiErrorResponseSchema.safeParse(error.details).data?.error
    .details;
  return typeof details === "object" &&
    details !== null &&
    "existingId" in details &&
    typeof details.existingId === "string"
    ? details.existingId
    : null;
}

export function BookmarkDialog({
  categories,
  initialUrl = "",
  onClose,
  onShowExisting,
}: {
  categories: CategoryWithCount[];
  initialUrl?: string | undefined;
  onClose: () => void;
  onShowExisting?: (url: string) => void;
}) {
  const queryClient = useQueryClient();
  const [contentKind, setContentKind] = useState<"link" | "image">("link");
  const [imageBusy, setImageBusy] = useState(false);
  const [url, setUrl] = useState(initialUrl);
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState<"ai" | "manual" | "none">(() => {
    const stored = localStorage.getItem("bookmarkMode");
    return stored === "manual" || stored === "none" ? stored : "ai";
  });
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [newCategoryName, setNewCategoryName] = useState("");
  const createCategoryMutation = useMutation({
    mutationFn: createCategory,
    onSuccess: (category) => {
      setCategoryId(category.id);
      setNewCategoryName("");
      toast.success("카테고리를 만들었어요");
      void queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: () => toast.error("카테고리를 만들지 못했어요"),
  });
  const mutation = useMutation({
    mutationFn: createBookmark,
    onSuccess: () => {
      localStorage.setItem("bookmarkMode", mode);
      toast.success("북마크를 저장했어요");
      void queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      void queryClient.invalidateQueries({ queryKey: ["places"] });
      void queryClient.invalidateQueries({ queryKey: ["categories"] });
      onClose();
    },
    onError: (error) => {
      if (error instanceof ApiClientError && error.status === 409) {
        const existingId = existingBookmarkId(error);
        toast.error(
          "이미 저장된 링크예요",
          existingId && onShowExisting
            ? {
                action: {
                  label: "보기",
                  onClick: () => void showExisting(existingId),
                },
              }
            : undefined,
        );
        return;
      }
      toast.error("저장하지 못했어요");
    },
  });

  // 서버가 정규화해 저장한 URL로 찾아야 추적 파라미터가 붙은 링크도 걸린다.
  async function showExisting(id: string) {
    try {
      const existing = await getBookmark(id);
      if (existing.kind === "link") {
        onClose();
        onShowExisting?.(existing.url);
      }
    } catch {
      toast.error("저장된 링크를 불러오지 못했어요");
    }
  }

  async function pasteUrl() {
    try {
      const link = extractUrl(await navigator.clipboard.readText());
      if (link) {
        setUrl(link);
      } else {
        toast.error("클립보드에 링크가 없어요");
      }
    } catch {
      toast.error(
        "클립보드를 읽지 못했어요. 입력칸을 길게 눌러 붙여넣어 주세요.",
      );
    }
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const body: CreateBookmarkRequest =
      mode === "manual"
        ? { url, mode, categoryId, title: title.trim() || null }
        : { url, mode, title: title.trim() || null };
    mutation.mutate(body);
  }

  return (
    <Dialog
      closeDisabled={contentKind === "image" && imageBusy}
      title="북마크 추가"
      onClose={onClose}
    >
      <fieldset className="mb-4 grid grid-cols-2 gap-2 text-sm">
        <legend className="sr-only">항목 유형</legend>
        <Chip
          active={contentKind === "link"}
          disabled={imageBusy}
          onClick={() => setContentKind("link")}
        >
          링크
        </Chip>
        <Chip
          active={contentKind === "image"}
          onClick={() => setContentKind("image")}
        >
          이미지
        </Chip>
      </fieldset>
      {contentKind === "image" ? (
        <div className="space-y-3">
          <p className="text-sm text-secondary">
            이미지마다 따로 저장하고 AI가 제목, 요약, 태그를 정리해요.
          </p>
          <ImageUpload
            onBusyChange={setImageBusy}
            onAllSettled={({ successCount, failureCount }) => {
              if (successCount === 0 || failureCount > 0) {
                return;
              }
              toast.success("이미지를 저장했어요");
              void queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
              void queryClient.invalidateQueries({ queryKey: ["places"] });
              void queryClient.invalidateQueries({ queryKey: ["categories"] });
              onClose();
            }}
            onUploaded={() => undefined}
          />
        </div>
      ) : (
        <form className="space-y-4" onSubmit={submit}>
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Field label="URL">
                <input
                  className="input"
                  enterKeyHint="done"
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://"
                  required
                  type="url"
                  value={url}
                />
              </Field>
            </div>
            {"clipboard" in navigator ? (
              <button
                className="btn-secondary shrink-0"
                onClick={() => void pasteUrl()}
                type="button"
              >
                붙여넣기
              </button>
            ) : null}
          </div>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">분류</legend>
            <div className="grid grid-cols-3 gap-2 text-sm">
              {BOOKMARK_MODES.map(({ value, label }) => (
                <Chip
                  active={mode === value}
                  key={value}
                  onClick={() => setMode(value)}
                >
                  {label}
                </Chip>
              ))}
            </div>
            <p className="mt-2 text-xs text-secondary">
              {BOOKMARK_MODES.find(({ value }) => value === mode)?.hint}
            </p>
          </fieldset>
          {mode === "manual" ? (
            <div className="space-y-3">
              <Field label="카테고리">
                <select
                  className="input"
                  onChange={(e) => setCategoryId(e.target.value)}
                  required
                  value={categoryId}
                >
                  <option value="" disabled>
                    카테고리를 선택하세요
                  </option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="flex gap-2">
                <input
                  className="input"
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="새 카테고리 (예: 💻 개발)"
                  value={newCategoryName}
                />
                <button
                  className="btn-secondary shrink-0"
                  disabled={
                    createCategoryMutation.isPending || !newCategoryName.trim()
                  }
                  onClick={() =>
                    createCategoryMutation.mutate({ name: newCategoryName })
                  }
                  type="button"
                >
                  새 카테고리
                </button>
              </div>
            </div>
          ) : null}
          <Field label="제목(선택)">
            <input
              className="input"
              enterKeyHint="done"
              onChange={(e) => setTitle(e.target.value)}
              placeholder="비워 두면 자동으로 채워요"
              value={title}
            />
          </Field>
          <div className="dialog-actions">
            <button
              className="btn-primary w-full"
              disabled={
                mutation.isPending || (mode === "manual" && !categoryId)
              }
              type="submit"
            >
              {mutation.isPending ? "저장 중…" : "저장"}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

export function EditBookmarkDialog({
  bookmark,
  categories,
  onClose,
}: {
  bookmark: Bookmark;
  categories: CategoryWithCount[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(bookmark.title ?? "");
  const [description, setDescription] = useState(bookmark.description ?? "");
  const [tags, setTags] = useState(bookmark.tags);
  const [metadata, setMetadata] = useState(() =>
    metadataRows(bookmark.metadata),
  );
  const [metadataError, setMetadataError] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState(bookmark.categoryId ?? "");
  const mutation = useMutation({
    mutationFn: (normalizedMetadata: Record<string, string>) =>
      updateBookmark(bookmark.id, {
        title: title || null,
        description: description || null,
        tags,
        categoryId: categoryId || null,
        metadata: normalizedMetadata,
      }),
    onSuccess: () => {
      toast.success("수정했어요");
      void queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      void queryClient.invalidateQueries({ queryKey: ["places"] });
      void queryClient.invalidateQueries({ queryKey: ["categories"] });
      onClose();
    },
    onError: () => toast.error("수정하지 못했어요"),
  });
  return (
    <Dialog title="북마크 편집" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          const normalized = normalizeMetadataRows(metadata);
          if (!normalized.success) {
            setMetadataError(normalized.message);
            return;
          }
          setMetadataError(null);
          mutation.mutate(normalized.metadata);
        }}
      >
        <Field label="제목">
          <input
            className="input"
            onChange={(e) => setTitle(e.target.value)}
            value={title}
          />
        </Field>
        <Field label="설명">
          <textarea
            className="input"
            onChange={(e) => setDescription(e.target.value)}
            value={description}
          />
        </Field>
        <Field label="카테고리">
          <select
            className="input"
            onChange={(event) => setCategoryId(event.target.value)}
            value={categoryId}
          >
            <option value="">미분류</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </Field>
        <TagInput value={tags} onChange={setTags} />
        <BookmarkMetadataEditor
          error={metadataError}
          rows={metadata}
          onChange={(rows) => {
            setMetadata(rows);
            setMetadataError(null);
          }}
        />
        {bookmark.aiModel ? (
          <p className="text-xs text-secondary">
            AI 분류 모델: {bookmark.aiModel}
          </p>
        ) : null}
        <div className="dialog-actions">
          <button
            className="btn-primary w-full"
            disabled={mutation.isPending}
            type="submit"
          >
            {mutation.isPending ? "저장 중…" : "저장"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function ReminderDialog({
  bookmark,
  onClose,
  reminder,
}: {
  bookmark: Pick<Bookmark, "id" | "title" | "url">;
  onClose: () => void;
  // 있으면 새로 만들지 않고 그 리마인더의 시각을 바꾼다.
  reminder?: Pick<
    ReminderWithBookmark,
    "id" | "note" | "recurrence" | "remindAt" | "status"
  >;
}) {
  const queryClient = useQueryClient();
  const [presets] = useState(() =>
    reminderPresets().map(({ label, date }) => ({
      label,
      value: toDatetimeLocalValue(date),
    })),
  );
  // 앞으로 울릴 리마인더를 고치는 중이면 그 시각, 아니면 1시간 뒤에서 시작한다.
  const [initial] = useState(() => {
    const scheduledAt = reminder ? new Date(reminder.remindAt) : new Date(0);
    return splitDatetimeLocalValue(
      toDatetimeLocalValue(
        scheduledAt > new Date()
          ? scheduledAt
          : new Date(Date.now() + 60 * 60 * 1000),
      ),
    );
  });
  const [remindDate, setRemindDate] = useState(initial.date);
  const [remindTime, setRemindTime] = useState(initial.time);
  const remindAt = joinDatetimeLocalValue(remindDate, remindTime);
  const [note, setNote] = useState(reminder?.note ?? "");
  const [recurrence, setRecurrence] = useState<ReminderRecurrence>(
    reminder?.recurrence ?? "none",
  );
  // 예약된 리마인더에서 메모만 고쳤으면 일정은 건드리지 않는다.
  const isNoteOnly =
    reminder !== undefined &&
    reminder.status !== "sent" &&
    remindDate === initial.date &&
    remindTime === initial.time &&
    recurrence === reminder.recurrence;
  const mutation = useMutation({
    mutationFn: async () => {
      const schedule = {
        remindAt: new Date(remindAt).toISOString(),
        note: note.trim() || null,
        recurrence,
        recurrenceTimezone:
          Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      };
      if (!reminder) {
        return createReminder({ bookmarkId: bookmark.id, ...schedule });
      }
      if (reminder.status !== "sent") {
        try {
          return await updateReminder(
            reminder.id,
            // 멈춰 둔 반복 알림도 시각을 새로 정하면 다시 켠다.
            isNoteOnly
              ? { note: schedule.note }
              : { ...schedule, isEnabled: true },
          );
        } catch (error) {
          // 고치는 사이에 울렸으면 지난 알림이 되어 있으므로 아래에서 다시 예약한다.
          if (!(error instanceof ApiClientError && error.status === 404)) {
            throw error;
          }
        }
      }
      return rescheduleReminder(reminder.id, schedule);
    },
    onSuccess: () => {
      toast.success(
        isNoteOnly
          ? "메모를 저장했어요"
          : `${formatSchedule(new Date(remindAt))} 알림을 저장했어요`,
      );
      void queryClient.invalidateQueries({ queryKey: ["reminders"] });
      onClose();
    },
    onError: (error) => {
      if (error instanceof ApiClientError && error.status === 400) {
        toast.error(`리마인더를 저장하지 못했어요 — ${error.message}`);
        return;
      }
      toast.error("리마인더를 저장하지 못했어요");
    },
  });
  return (
    <Dialog title="리마인더 설정" onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!remindAt) {
            toast.error("알림 날짜와 시간을 선택하세요");
            return;
          }
          mutation.mutate();
        }}
      >
        <p className="line-clamp-2 text-sm text-secondary">
          {bookmark.title ?? bookmark.url}
        </p>
        <PushOffNotice />
        <fieldset className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <legend className="sr-only">빠른 선택</legend>
          {presets.map(({ label, value }) => (
            <Chip
              active={remindAt === value}
              key={label}
              onClick={() => {
                const { date, time } = splitDatetimeLocalValue(value);
                setRemindDate(date);
                setRemindTime(time);
              }}
            >
              {label}
            </Chip>
          ))}
        </fieldset>
        <DateTime24Field
          date={remindDate}
          minDate={
            splitDatetimeLocalValue(toDatetimeLocalValue(new Date())).date
          }
          onDateChange={setRemindDate}
          onTimeChange={setRemindTime}
          time={remindTime}
        />
        <Field label="반복">
          <select
            className="input"
            onChange={(event) =>
              setRecurrence(event.target.value as ReminderRecurrence)
            }
            value={recurrence}
          >
            <option value="none">반복 없음</option>
            <option value="daily">매일</option>
            <option value="weekly">매주</option>
            <option value="monthly">매월</option>
          </select>
        </Field>
        <Field label="메모(선택)">
          <textarea
            className="input"
            onChange={(event) => setNote(event.target.value)}
            value={note}
          />
        </Field>
        <div className="dialog-actions">
          <button
            className="btn-primary w-full"
            disabled={mutation.isPending}
            type="submit"
          >
            {mutation.isPending ? "저장 중…" : "저장"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

// Native datetime-local renders its time picker in the OS locale's 12/24h
// clock, which no attribute overrides. This drives a native date input plus
// separate hour (00-23) / minute selects so the time is always 24-hour.
function DateTime24Field({
  date,
  time,
  minDate,
  onDateChange,
  onTimeChange,
}: {
  date: string;
  time: string;
  minDate: string;
  onDateChange: (value: string) => void;
  onTimeChange: (value: string) => void;
}) {
  const dateId = useId();
  const [hour = "", minute = ""] = time.split(":");
  const pad = (value: number) => String(value).padStart(2, "0");
  const hours = Array.from({ length: 24 }, (_, index) => pad(index));
  const minutes = Array.from({ length: 60 }, (_, index) => pad(index));
  const setHour = (value: string) => onTimeChange(`${value}:${minute || "00"}`);
  const setMinute = (value: string) => onTimeChange(`${hour || "00"}:${value}`);
  return (
    <div className="flex flex-col gap-1.5 text-sm font-medium">
      <label htmlFor={dateId}>알림 시간</label>
      <div className="grid grid-cols-[1fr_auto_1fr] gap-2 min-[375px]:grid-cols-[minmax(0,1fr)_4.75rem_auto_4.75rem]">
        <input
          className="input col-span-full min-[375px]:col-span-1"
          id={dateId}
          min={minDate}
          onChange={(event) => onDateChange(event.target.value)}
          type="date"
          value={date}
        />
        <select
          aria-label="시"
          className="input"
          onChange={(event) => setHour(event.target.value)}
          value={hour}
        >
          {hours.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
        <span className="self-center text-secondary">:</span>
        <select
          aria-label="분"
          className="input"
          onChange={(event) => setMinute(event.target.value)}
          value={minute}
        >
          {minutes.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactElement<{ id?: string }>;
}) {
  const generatedId = useId();
  const controlId = children.props.id ?? generatedId;
  return (
    <label
      className="flex flex-col gap-1.5 text-sm font-medium"
      htmlFor={controlId}
    >
      <span>{label}</span>
      {cloneElement(children, { id: controlId })}
    </label>
  );
}
