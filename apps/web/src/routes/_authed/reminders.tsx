import type { ReminderWithBookmark } from "@my-bookmark/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Clock, Pause, Pencil, Play, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  cancelReminder,
  listReminders,
  updateReminder,
} from "../../lib/api-client";
import { formatSchedule } from "../../lib/datetime";
import { ReminderDialog } from "./-components/bookmark-dialogs";
import { LoadError } from "./-components/load-error";
import { PushOffNotice } from "./-components/push-off-notice";

export const Route = createFileRoute("/_authed/reminders")({
  component: RemindersPage,
});

const RECURRENCE_LABELS = {
  daily: "매일",
  weekly: "매주",
  monthly: "매월",
} as const;

export function RemindersPage() {
  const queryClient = useQueryClient();
  const [editTarget, setEditTarget] = useState<ReminderWithBookmark | null>(
    null,
  );
  const remindersQuery = useQuery({
    queryKey: ["reminders"],
    queryFn: listReminders,
  });
  const cancelMutation = useMutation({
    mutationFn: (id: string) => cancelReminder(id),
    onSuccess: () => {
      toast.success("리마인더를 삭제했어요");
      void queryClient.invalidateQueries({ queryKey: ["reminders"] });
    },
    onError: () => toast.error("리마인더를 삭제하지 못했어요"),
  });
  const toggleMutation = useMutation({
    mutationFn: ({ id, isEnabled }: { id: string; isEnabled: boolean }) =>
      updateReminder(id, { isEnabled }),
    onSuccess: (_, { isEnabled }) => {
      toast.success(
        isEnabled ? "반복 알림을 다시 켰어요" : "반복 알림을 멈췄어요",
      );
      void queryClient.invalidateQueries({ queryKey: ["reminders"] });
    },
    onError: () => toast.error("리마인더 상태를 변경하지 못했어요"),
  });
  const reminders = remindersQuery.data?.items ?? [];
  const sections = [
    {
      title: "예정",
      items: reminders.filter(({ status }) => status !== "sent"),
    },
    {
      title: "지난 알림",
      // 서버는 이른 시각부터 준다. 지난 알림은 최근 것이 먼저 필요하다.
      items: reminders.filter(({ status }) => status === "sent").reverse(),
    },
  ].filter(({ items }) => items.length > 0);

  return (
    <main className="page-stack">
      <h1 className="page-title">리마인더</h1>
      <PushOffNotice />

      {sections.map(({ title, items }) => (
        <section aria-label={title} className="space-y-3" key={title}>
          <h2 className="px-1 text-sm font-semibold text-secondary">
            {title} {items.length}
          </h2>
          {items.map((reminder) => (
            <ReminderCard
              isBusy={cancelMutation.isPending || toggleMutation.isPending}
              key={reminder.id}
              onDelete={() => {
                if (window.confirm("이 리마인더를 삭제할까요?")) {
                  cancelMutation.mutate(reminder.id);
                }
              }}
              onEdit={() => setEditTarget(reminder)}
              onToggle={() =>
                toggleMutation.mutate({
                  id: reminder.id,
                  isEnabled: !reminder.isEnabled,
                })
              }
              reminder={reminder}
            />
          ))}
        </section>
      ))}

      {remindersQuery.isPending ? (
        <p className="py-8 text-center text-secondary" role="status">
          불러오는 중…
        </p>
      ) : null}
      {reminders.length === 0 && remindersQuery.isError ? (
        <LoadError
          onRetry={() => void remindersQuery.refetch()}
          title="리마인더를 불러오지 못했어요"
        />
      ) : null}
      {reminders.length === 0 && remindersQuery.isSuccess ? (
        <div className="empty-state">
          <Clock
            aria-hidden="true"
            className="mx-auto h-10 w-10 text-secondary"
          />
          <p className="mt-4 text-lg font-semibold">예정된 리마인더가 없어요</p>
          <p className="mt-1 text-sm text-secondary">
            라이브러리에서 북마크의 ⋮ 메뉴를 열어 리마인더를 추가하세요.
          </p>
        </div>
      ) : null}

      {editTarget ? (
        <ReminderDialog
          bookmark={editTarget.bookmark}
          onClose={() => setEditTarget(null)}
          reminder={editTarget}
        />
      ) : null}
    </main>
  );
}

function ReminderCard({
  reminder,
  isBusy,
  onDelete,
  onEdit,
  onToggle,
}: {
  reminder: ReminderWithBookmark;
  isBusy: boolean;
  onDelete: () => void;
  onEdit: () => void;
  onToggle: () => void;
}) {
  const { bookmark, recurrence, isEnabled } = reminder;
  const title =
    bookmark.title ?? (bookmark.kind === "image" ? "이미지" : bookmark.url);
  const isSent = reminder.status === "sent";
  const isPaused = recurrence !== "none" && !isEnabled;
  const isPast = new Date(reminder.remindAt).getTime() < Date.now();
  return (
    <article className="bookmark-card">
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <p
            className={`font-semibold tabular-nums ${
              isPaused ? "text-secondary" : isPast ? "text-danger" : "text-link"
            }`}
            data-reminder-date
          >
            {formatSchedule(new Date(reminder.remindAt))}
          </p>
          {recurrence === "none" ? null : (
            <span className="rounded-lg bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950 dark:text-blue-200">
              {RECURRENCE_LABELS[recurrence]}
            </span>
          )}
          {isPaused ? (
            <span className="rounded-lg bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
              멈춤
            </span>
          ) : null}
        </div>
        <div className="-mr-2 -mt-2.5 flex shrink-0">
          {recurrence === "none" ? null : (
            <button
              aria-label={`${title} 리마인더 ${isEnabled ? "비활성화" : "활성화"}`}
              className="icon-button"
              disabled={isBusy}
              onClick={onToggle}
              type="button"
            >
              {isEnabled ? (
                <Pause className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4" />
              )}
            </button>
          )}
          <button
            aria-label={`${title} ${isSent ? "다시 알림" : "시간 변경"}`}
            className="icon-button"
            onClick={onEdit}
            type="button"
          >
            {isSent ? (
              <RotateCcw className="h-4 w-4" />
            ) : (
              <Pencil className="h-4 w-4" />
            )}
          </button>
          <button
            aria-label={`${title} 리마인더 삭제`}
            className="icon-button"
            disabled={isBusy}
            onClick={onDelete}
            type="button"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
      <h3 className="mt-1 line-clamp-2 font-semibold tracking-[-0.01em]">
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
      </h3>
      {reminder.note ? (
        <p className="mt-1 text-sm leading-6 text-zinc-600 dark:text-zinc-300">
          {reminder.note}
        </p>
      ) : null}
    </article>
  );
}
