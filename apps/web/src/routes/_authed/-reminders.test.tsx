import type { ReminderWithBookmark } from "@my-bookmark/shared";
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
  cancelReminder,
  getPushStatus,
  listReminders,
  updateReminder,
} from "../../lib/api-client";
import { RemindersPage } from "./reminders";

vi.mock("@tanstack/react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-router")>()),
  Link: (await import("../../__tests__/support/router-link")).RouterLink,
}));
vi.mock("../../lib/api-client", () => ({
  cancelReminder: vi.fn(),
  getPushStatus: vi.fn(),
  listReminders: vi.fn(),
  rescheduleReminder: vi.fn(),
  updateReminder: vi.fn(),
}));

const baseReminder: ReminderWithBookmark = {
  id: "11111111-1111-4111-8111-111111111111",
  userId: "22222222-2222-4222-8222-222222222222",
  bookmarkId: "33333333-3333-4333-8333-333333333333",
  remindAt: "2026-07-14T09:00:00.000Z",
  note: null,
  status: "sent",
  sentAt: "2026-07-14T09:00:00.000Z",
  recurrence: "none",
  recurrenceTimezone: "Asia/Seoul",
  isEnabled: true,
  createdAt: "2026-07-13T09:00:00.000Z",
  bookmark: {
    id: "33333333-3333-4333-8333-333333333333",
    kind: "link",
    url: "https://example.com",
    title: "지난 링크",
  },
};

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <RemindersPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2026-07-15T09:00:00.000Z"));
  vi.mocked(getPushStatus).mockResolvedValue({
    enabled: true,
    subscriptionCount: 1,
    vapidPublicKey: "test-key",
  });
  vi.mocked(listReminders).mockResolvedValue({
    items: [
      baseReminder,
      {
        ...baseReminder,
        id: "44444444-4444-4444-8444-444444444444",
        remindAt: "2026-07-14T10:00:00.000Z",
        status: "pending",
        recurrence: "daily",
        isEnabled: false,
        bookmark: { ...baseReminder.bookmark, title: "반복 링크" },
      },
    ],
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("RemindersPage", () => {
  it("marks past reminders red and offers rescheduling", async () => {
    renderPage();
    const title = await screen.findByRole("link", { name: "지난 링크" });
    const article = title.closest("article");
    expect(article?.querySelector("[data-reminder-date]")?.className).toContain(
      "text-danger",
    );
    expect(
      screen.getByRole("button", { name: "지난 링크 다시 알림" }),
    ).toBeTruthy();
  });

  it("shows recurrence state and can re-enable it", async () => {
    vi.mocked(updateReminder).mockResolvedValue({} as never);
    renderPage();

    expect(await screen.findByText("매일")).toBeTruthy();
    expect(screen.getByText("멈춤")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: "반복 링크 리마인더 활성화" }),
    );

    await waitFor(() =>
      expect(updateReminder).toHaveBeenCalledWith(
        "44444444-4444-4444-8444-444444444444",
        { isEnabled: true },
      ),
    );
  });

  it("removes a sent reminder only after confirmation", async () => {
    vi.mocked(cancelReminder).mockResolvedValue();
    const confirmSpy = vi.fn(() => false);
    vi.stubGlobal("confirm", confirmSpy);
    renderPage();

    const remove = await screen.findByRole("button", {
      name: "지난 링크 리마인더 삭제",
    });
    fireEvent.click(remove);
    expect(cancelReminder).not.toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    fireEvent.click(remove);
    await waitFor(() =>
      expect(cancelReminder).toHaveBeenCalledWith(baseReminder.id),
    );
  });

  it("lists upcoming reminders before past ones, most recent past first", async () => {
    const reminder = (
      id: string,
      title: string,
      overrides: Partial<ReminderWithBookmark>,
    ): ReminderWithBookmark => ({
      ...baseReminder,
      ...overrides,
      id,
      bookmark: { ...baseReminder.bookmark, title },
    });
    // 서버는 시각 오름차순으로 준다.
    vi.mocked(listReminders).mockResolvedValue({
      items: [
        reminder("1", "오래된 알림", { remindAt: "2026-07-01T00:00:00.000Z" }),
        reminder("2", "최근 알림", { remindAt: "2026-07-14T00:00:00.000Z" }),
        reminder("3", "다음 알림", {
          remindAt: "2026-07-16T00:00:00.000Z",
          status: "pending",
          sentAt: null,
        }),
      ],
    });
    renderPage();

    await screen.findByRole("link", { name: "다음 알림" });
    expect(screen.getAllByRole("link").map((link) => link.textContent)).toEqual(
      ["다음 알림", "최근 알림", "오래된 알림"],
    );
  });

  it("links to settings while push is off", async () => {
    vi.mocked(getPushStatus).mockResolvedValue({
      enabled: false,
      subscriptionCount: 0,
      vapidPublicKey: "test-key",
    });
    renderPage();

    const link = await screen.findByRole("link", { name: "설정에서 켜기" });
    expect(link.getAttribute("href")).toBe("/settings");
  });

  it("does not call a failed load an empty list", async () => {
    vi.mocked(listReminders).mockRejectedValue(new Error("offline"));
    renderPage();

    expect(
      await screen.findByText("리마인더를 불러오지 못했어요"),
    ).toBeTruthy();
    expect(screen.queryByText("예정된 리마인더가 없어요")).toBeNull();
  });
});
