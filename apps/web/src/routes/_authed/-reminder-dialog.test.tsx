import type { Bookmark } from "@my-bookmark/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ApiClientError,
  createReminder,
  getPushStatus,
  rescheduleReminder,
  updateReminder,
} from "../../lib/api-client";
import { ReminderDialog } from "./-components/bookmark-dialogs";

vi.mock("../../lib/api-client", () => ({
  ApiClientError: class ApiClientError extends Error {
    constructor(
      message: string,
      public readonly status = 500,
    ) {
      super(message);
    }
  },
  createBookmark: vi.fn(),
  createCategory: vi.fn(),
  createReminder: vi.fn(),
  getPushStatus: vi.fn(),
  rescheduleReminder: vi.fn(),
  updateBookmark: vi.fn(),
  updateReminder: vi.fn(),
}));

const bookmark: Bookmark = {
  id: "11111111-1111-4111-8111-111111111111",
  userId: "22222222-2222-4222-8222-222222222222",
  kind: "link",
  url: "https://example.com",
  image: null,
  title: "Example",
  description: null,
  siteName: null,
  faviconUrl: null,
  ogImageUrl: null,
  categoryId: null,
  tags: [],
  metadata: {},
  aiStatus: "done",
  aiModel: null,
  places: [],
  createdAt: "2026-07-01T00:00:00.000Z",
  updatedAt: "2026-07-01T00:00:00.000Z",
};

function renderDialog(
  props: Partial<React.ComponentProps<typeof ReminderDialog>> = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ReminderDialog bookmark={bookmark} onClose={vi.fn()} {...props} />
    </QueryClientProvider>,
  );
}

function submitDialog(): void {
  const form = screen.getByRole("button", { name: "저장" }).closest("form");
  if (!form) {
    throw new Error("Reminder form is missing");
  }
  fireEvent.submit(form);
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getPushStatus).mockResolvedValue({
    enabled: true,
    subscriptionCount: 1,
    vapidPublicKey: "test-key",
  });
  vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({
    locale: "ko-KR",
    calendar: "gregory",
    numberingSystem: "latn",
    timeZone: "Asia/Seoul",
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ReminderDialog", () => {
  it("sends the selected recurrence and browser timezone", async () => {
    vi.mocked(createReminder).mockResolvedValue({} as never);
    renderDialog();

    fireEvent.change(screen.getByLabelText("반복"), {
      target: { value: "weekly" },
    });
    submitDialog();

    await waitFor(() =>
      expect(createReminder).toHaveBeenCalledWith(
        expect.objectContaining({
          bookmarkId: bookmark.id,
          recurrence: "weekly",
          recurrenceTimezone: "Asia/Seoul",
        }),
      ),
    );
  });

  it("prefills the note and reuses a sent reminder row", async () => {
    vi.mocked(rescheduleReminder).mockResolvedValue({} as never);
    renderDialog({
      reminder: {
        id: "33333333-3333-4333-8333-333333333333",
        note: "기존 메모",
        recurrence: "none",
        remindAt: "2026-07-01T00:00:00.000Z",
        status: "sent",
      },
    });

    expect(
      (screen.getByLabelText("메모(선택)") as HTMLTextAreaElement).value,
    ).toBe("기존 메모");
    submitDialog();

    await waitFor(() =>
      expect(rescheduleReminder).toHaveBeenCalledWith(
        "33333333-3333-4333-8333-333333333333",
        expect.objectContaining({
          note: "기존 메모",
          recurrence: "none",
          recurrenceTimezone: "Asia/Seoul",
        }),
      ),
    );
  });

  it("edits a scheduled reminder in place, starting from its current time", async () => {
    vi.mocked(updateReminder).mockResolvedValue({} as never);
    const remindAt = new Date(Date.now() + 3 * 86_400_000);
    remindAt.setSeconds(0, 0);
    renderDialog({
      reminder: {
        id: "33333333-3333-4333-8333-333333333333",
        note: null,
        recurrence: "weekly",
        remindAt: remindAt.toISOString(),
        status: "pending",
      },
    });

    // 일정을 바꾸면 멈춰 둔 알림도 다시 켠다.
    fireEvent.change(screen.getByLabelText("반복"), {
      target: { value: "none" },
    });
    submitDialog();

    await waitFor(() =>
      expect(updateReminder).toHaveBeenCalledWith(
        "33333333-3333-4333-8333-333333333333",
        expect.objectContaining({
          isEnabled: true,
          recurrence: "none",
          remindAt: remindAt.toISOString(),
        }),
      ),
    );
    expect(createReminder).not.toHaveBeenCalled();
    expect(rescheduleReminder).not.toHaveBeenCalled();
  });

  it("leaves the schedule and pause alone when only the note changes", async () => {
    vi.mocked(updateReminder).mockResolvedValue({} as never);
    renderDialog({
      reminder: {
        id: "33333333-3333-4333-8333-333333333333",
        note: null,
        recurrence: "monthly",
        remindAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
        status: "pending",
      },
    });

    fireEvent.change(screen.getByLabelText("메모(선택)"), {
      target: { value: "예약 확인" },
    });
    submitDialog();

    await waitFor(() =>
      expect(updateReminder).toHaveBeenCalledWith(
        "33333333-3333-4333-8333-333333333333",
        { note: "예약 확인" },
      ),
    );
  });

  it("reschedules a reminder that fired while it was being edited", async () => {
    vi.mocked(updateReminder).mockRejectedValue(
      new ApiClientError("Reminder not found", 404),
    );
    vi.mocked(rescheduleReminder).mockResolvedValue({} as never);
    renderDialog({
      reminder: {
        id: "33333333-3333-4333-8333-333333333333",
        note: null,
        recurrence: "none",
        remindAt: new Date(Date.now() + 60_000).toISOString(),
        status: "pending",
      },
    });

    fireEvent.click(screen.getByRole("button", { name: "일주일 뒤" }));
    submitDialog();

    await waitFor(() => expect(rescheduleReminder).toHaveBeenCalledOnce());
  });

  it("fills the date and time from a preset", async () => {
    vi.mocked(createReminder).mockResolvedValue({} as never);
    renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "내일 아침" }));
    submitDialog();

    const expected = new Date();
    expected.setDate(expected.getDate() + 1);
    expected.setHours(9, 0, 0, 0);
    await waitFor(() =>
      expect(createReminder).toHaveBeenCalledWith(
        expect.objectContaining({ remindAt: expected.toISOString() }),
      ),
    );
  });
});
