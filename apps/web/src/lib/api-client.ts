import {
  type AiAccountUsageResponse,
  type AiAnalyticsResponse,
  type AiConnectionTestResponse,
  type AiStatusResponse,
  type AiUsageResponse,
  type ApiKeysResponse,
  aiAccountUsageResponseSchema,
  aiAnalyticsResponseSchema,
  aiConnectionTestResponseSchema,
  aiStatusResponseSchema,
  aiUsageResponseSchema,
  apiKeysResponseSchema,
  type Bookmark,
  type BookmarksResponse,
  bookmarkSchema,
  bookmarksResponseSchema,
  type CategoriesResponse,
  type Category,
  type CreateApiKeyRequest,
  type CreateApiKeyResponse,
  type CreateBookmarkRequest,
  type CreateCategoryRequest,
  type CreateReminderRequest,
  categoriesResponseSchema,
  categorySchema,
  createApiKeyResponseSchema,
  type MeResponse,
  meResponseSchema,
  type PlaceGroupsResponse,
  type PushStatusResponse,
  type PushSubscriptionRequest,
  type PushTestResponse,
  placeGroupsResponseSchema,
  pushStatusResponseSchema,
  pushTestResponseSchema,
  type ReminderResponse,
  type RemindersResponse,
  type RescheduleReminderRequest,
  reminderResponseSchema,
  remindersResponseSchema,
  type UpdateBookmarkRequest,
  type UpdateCategoryRequest,
  type UpdateReminderRequest,
} from "@my-bookmark/shared";
import { navigateToLogin } from "./auth-redirect";
import { getSupabase } from "./supabase";

const apiUrl =
  import.meta.env.VITE_API_URL ||
  (import.meta.env.DEV ? "http://localhost:3001" : "");

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

function throwExpiredSession(): never {
  navigateToLogin();
  throw new ApiClientError("로그인이 필요합니다", 401);
}

async function getAccessToken() {
  const supabase = await getSupabase();
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    throw error;
  }
  return data.session?.access_token;
}

async function refreshAccessToken() {
  const supabase = await getSupabase();
  const { data, error } = await supabase.auth.refreshSession();
  if (error) {
    throw error;
  }
  return data.session?.access_token;
}

async function apiFetch(path: string, init: RequestInit = {}) {
  const token = await getAccessToken();
  if (!token) {
    throwExpiredSession();
  }
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");

  if (
    init.body &&
    !(init.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${apiUrl}${path}`, { ...init, headers });

  if (response.status === 401) {
    let refreshedToken: string | undefined;
    try {
      refreshedToken = await refreshAccessToken();
    } catch {
      throwExpiredSession();
    }
    if (!refreshedToken) {
      throwExpiredSession();
    }
    headers.set("Authorization", `Bearer ${refreshedToken}`);
    const retriedResponse = await fetch(`${apiUrl}${path}`, {
      ...init,
      headers,
    });
    if (retriedResponse.status === 401) {
      throwExpiredSession();
    }
    return retriedResponse;
  }

  return response;
}

async function parseJsonResponse<T>(
  response: Response,
  parse: (json: unknown) => T,
): Promise<T> {
  if (!response.ok) {
    let details: unknown;
    let message = "요청을 처리하지 못했습니다";
    try {
      const json = await response.json();
      details = json;
      const maybeError = json as { error?: { message?: unknown } };
      if (typeof maybeError.error?.message === "string") {
        message = maybeError.error.message;
      }
    } catch {
      // Ignore malformed error payloads; status still carries failure.
    }
    throw new ApiClientError(message, response.status, details);
  }

  return parse(await response.json());
}

export async function getMe(): Promise<MeResponse> {
  // 연결 확인을 겸한다. VPN이 꺼지면 요청도, 그 앞의 만료된 토큰 갱신도 한참 매달려 있으므로
  // 8초 안에 끝나지 않으면 끊긴 것으로 본다.
  const timeout = AbortSignal.timeout(8000);
  const response = await Promise.race([
    apiFetch("/api/me", { signal: timeout }),
    new Promise<never>((_, reject) => {
      timeout.addEventListener("abort", () => reject(timeout.reason));
    }),
  ]);
  return parseJsonResponse(response, (json) => meResponseSchema.parse(json));
}

export async function listPlaceGroups(): Promise<PlaceGroupsResponse> {
  const response = await apiFetch("/api/places");
  return parseJsonResponse(response, (json) =>
    placeGroupsResponseSchema.parse(json),
  );
}

export async function getAiStatus(): Promise<AiStatusResponse> {
  const response = await apiFetch("/api/ai");
  return parseJsonResponse(response, (json) =>
    aiStatusResponseSchema.parse(json),
  );
}

export async function testAiConnection(): Promise<AiConnectionTestResponse> {
  const response = await apiFetch("/api/ai/test", { method: "POST" });
  return parseJsonResponse(response, (json) =>
    aiConnectionTestResponseSchema.parse(json),
  );
}

export async function getAiAnalytics(
  days: number,
): Promise<AiAnalyticsResponse> {
  const response = await apiFetch(`/api/ai/analytics?days=${days}`);
  return parseJsonResponse(response, (json) =>
    aiAnalyticsResponseSchema.parse(json),
  );
}

export async function getAiUsage(days: number): Promise<AiUsageResponse> {
  const response = await apiFetch(`/api/ai/usage?days=${days}`);
  return parseJsonResponse(response, (json) =>
    aiUsageResponseSchema.parse(json),
  );
}

export async function getAiAccountUsage(): Promise<AiAccountUsageResponse> {
  const response = await apiFetch("/api/ai/account");
  return parseJsonResponse(response, (json) =>
    aiAccountUsageResponseSchema.parse(json),
  );
}

export async function listApiKeys(): Promise<ApiKeysResponse> {
  const response = await apiFetch("/api/keys");
  return parseJsonResponse(response, (json) =>
    apiKeysResponseSchema.parse(json),
  );
}

export async function createApiKey(
  body: CreateApiKeyRequest,
): Promise<CreateApiKeyResponse> {
  const response = await apiFetch("/api/keys", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return parseJsonResponse(response, (json) =>
    createApiKeyResponseSchema.parse(json),
  );
}

export async function revokeApiKey(id: string): Promise<void> {
  const response = await apiFetch(`/api/keys/${id}`, { method: "DELETE" });
  if (!response.ok) {
    await parseJsonResponse(response, (json) => json);
  }
}

export async function listCategories(): Promise<CategoriesResponse> {
  const response = await apiFetch("/api/categories?withCounts=true");
  return parseJsonResponse(response, (json) =>
    categoriesResponseSchema.parse(json),
  );
}

export async function createCategory(
  body: CreateCategoryRequest,
): Promise<Category> {
  const response = await apiFetch("/api/categories", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return parseJsonResponse(response, (json) =>
    categorySchema.parse((json as { category?: unknown }).category),
  );
}

export async function updateCategory(
  id: string,
  body: UpdateCategoryRequest,
): Promise<Category> {
  const response = await apiFetch(`/api/categories/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  return parseJsonResponse(response, (json) =>
    categorySchema.parse((json as { category?: unknown }).category),
  );
}

export async function deleteCategory(id: string): Promise<void> {
  const response = await apiFetch(`/api/categories/${id}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    await parseJsonResponse(response, (json) => json);
  }
}

export async function reorderCategories(
  ids: string[],
): Promise<CategoriesResponse> {
  const response = await apiFetch("/api/categories/order", {
    method: "PUT",
    body: JSON.stringify({ ids }),
  });
  return parseJsonResponse(response, (json) =>
    categoriesResponseSchema.parse(json),
  );
}

export async function listBookmarks(params: {
  categoryId?: string;
  kind?: Bookmark["kind"];
  q?: string;
  cursor?: string;
}): Promise<BookmarksResponse> {
  const search = new URLSearchParams();
  if (params.categoryId) {
    search.set("categoryId", params.categoryId);
  }
  if (params.kind) {
    search.set("kind", params.kind);
  }
  if (params.q) {
    search.set("q", params.q);
  }
  if (params.cursor) {
    search.set("cursor", params.cursor);
  }
  const response = await apiFetch(`/api/bookmarks?${search.toString()}`);
  return parseJsonResponse(response, (json) =>
    bookmarksResponseSchema.parse(json),
  );
}

export async function createBookmark(
  body: CreateBookmarkRequest,
): Promise<Bookmark> {
  const response = await apiFetch("/api/bookmarks", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return parseJsonResponse(response, (json) =>
    bookmarkSchema.parse((json as { bookmark?: unknown }).bookmark),
  );
}

export async function createImage(file: File): Promise<Bookmark> {
  const form = new FormData();
  form.set("image", file, file.name);
  const response = await apiFetch("/api/images", {
    method: "POST",
    body: form,
  });
  return parseJsonResponse(response, (json) =>
    bookmarkSchema.parse((json as { bookmark?: unknown }).bookmark),
  );
}

export async function getBookmark(id: string): Promise<Bookmark> {
  const response = await apiFetch(`/api/bookmarks/${id}`);
  return parseJsonResponse(response, (json) =>
    bookmarkSchema.parse((json as { bookmark?: unknown }).bookmark),
  );
}

export async function updateBookmark(
  id: string,
  body: UpdateBookmarkRequest,
): Promise<Bookmark> {
  const response = await apiFetch(`/api/bookmarks/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  return parseJsonResponse(response, (json) =>
    bookmarkSchema.parse((json as { bookmark?: unknown }).bookmark),
  );
}

export async function recategorizeBookmark(id: string): Promise<Bookmark> {
  const response = await apiFetch(`/api/bookmarks/${id}/categorize`, {
    method: "POST",
  });
  return parseJsonResponse(response, (json) =>
    bookmarkSchema.parse((json as { bookmark?: unknown }).bookmark),
  );
}

export async function deleteBookmark(id: string): Promise<void> {
  const response = await apiFetch(`/api/bookmarks/${id}`, { method: "DELETE" });
  if (!response.ok) {
    await parseJsonResponse(response, (json) => json);
  }
}

export async function getPushStatus(): Promise<PushStatusResponse> {
  const response = await apiFetch("/api/push/status");
  return parseJsonResponse(response, (json) =>
    pushStatusResponseSchema.parse(json),
  );
}

export async function savePushSubscription(
  body: PushSubscriptionRequest,
): Promise<void> {
  const response = await apiFetch("/api/push/subscriptions", {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    await parseJsonResponse(response, (json) => json);
  }
}

export async function unsubscribePush(
  body: Partial<PushSubscriptionRequest>,
): Promise<void> {
  const response = await apiFetch("/api/push/unsubscribe", {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    await parseJsonResponse(response, (json) => json);
  }
}

export async function sendTestPush(): Promise<PushTestResponse> {
  const response = await apiFetch("/api/push/test", { method: "POST" });
  return parseJsonResponse(response, (json) =>
    pushTestResponseSchema.parse(json),
  );
}

export async function listReminders(): Promise<RemindersResponse> {
  const response = await apiFetch("/api/reminders");
  return parseJsonResponse(response, (json) =>
    remindersResponseSchema.parse(json),
  );
}

export async function createReminder(
  body: CreateReminderRequest,
): Promise<ReminderResponse> {
  const response = await apiFetch("/api/reminders", {
    method: "POST",
    body: JSON.stringify(body),
  });
  return parseJsonResponse(response, (json) =>
    reminderResponseSchema.parse(json),
  );
}

export async function updateReminder(
  id: string,
  body: UpdateReminderRequest,
): Promise<ReminderResponse> {
  const response = await apiFetch(`/api/reminders/${id}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  return parseJsonResponse(response, (json) =>
    reminderResponseSchema.parse(json),
  );
}

export async function rescheduleReminder(
  id: string,
  body: RescheduleReminderRequest,
): Promise<ReminderResponse> {
  const response = await apiFetch(`/api/reminders/${id}/reschedule`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return parseJsonResponse(response, (json) =>
    reminderResponseSchema.parse(json),
  );
}

export async function cancelReminder(id: string): Promise<void> {
  const response = await apiFetch(`/api/reminders/${id}`, { method: "DELETE" });
  if (!response.ok) {
    await parseJsonResponse(response, (json) => json);
  }
}
