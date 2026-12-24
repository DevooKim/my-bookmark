import type { AiAnalyticsRow, AiUsageEvent } from "@my-bookmark/shared";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import {
  getAiAccountUsage,
  getAiAnalytics,
  getAiUsage,
} from "../../lib/api-client";
import { Chip } from "./-components/chip";

export const Route = createFileRoute("/_authed/ai-usage")({
  component: AiUsagePage,
});

const dayOptions = [7, 30, 90] as const;

export function aggregateUsage(events: AiUsageEvent[]): {
  totals: {
    provider: AiUsageEvent["provider"];
    model: string;
    success: number;
    failed: number;
  }[];
  daily: { date: string; count: number }[];
} {
  const totalsByModel = new Map<
    string,
    {
      provider: AiUsageEvent["provider"];
      model: string;
      success: number;
      failed: number;
    }
  >();
  const countsByDate = new Map<string, number>();
  for (const event of events) {
    const total = totalsByModel.get(event.model) ?? {
      provider: event.provider,
      model: event.model,
      success: 0,
      failed: 0,
    };
    total[event.status === "success" ? "success" : "failed"] += 1;
    totalsByModel.set(event.model, total);
    const date = new Date(event.createdAt).toLocaleDateString("sv-SE");
    countsByDate.set(date, (countsByDate.get(date) ?? 0) + 1);
  }
  return {
    totals: [...totalsByModel.values()].sort(
      (a, b) => b.success + b.failed - (a.success + a.failed),
    ),
    daily: [...countsByDate.entries()]
      .map(([date, count]) => ({ date, count }))
      .sort((a, b) => (a.date < b.date ? 1 : -1)),
  };
}

export function modelLabel(model: string): string {
  return model;
}

export function aggregateAnalytics(rows: AiAnalyticsRow[]): {
  models: { model: string; usage: number; tokens: number; requests: number }[];
  dailyCost: { date: string; usage: number }[];
} {
  const byModel = new Map<
    string,
    { model: string; usage: number; tokens: number; requests: number }
  >();
  const costByDate = new Map<string, number>();
  for (const row of rows) {
    const model = byModel.get(row.model) ?? {
      model: row.model,
      usage: 0,
      tokens: 0,
      requests: 0,
    };
    model.usage += row.usage;
    model.tokens += row.tokens;
    model.requests += row.requests;
    byModel.set(row.model, model);
    costByDate.set(row.date, (costByDate.get(row.date) ?? 0) + row.usage);
  }
  return {
    models: [...byModel.values()].sort((a, b) => b.usage - a.usage),
    dailyCost: [...costByDate.entries()]
      .map(([date, usage]) => ({ date, usage }))
      .sort((a, b) => (a.date < b.date ? 1 : -1)),
  };
}

export function formatUsd(value: number): string {
  return `$${value.toFixed(4)}`;
}

export function AiUsagePage() {
  const [days, setDays] = useState<number>(30);
  const usageQuery = useQuery({
    queryKey: ["aiUsage", days],
    queryFn: () => getAiUsage(days),
  });
  const accountQuery = useQuery({
    queryKey: ["aiAccount"],
    queryFn: getAiAccountUsage,
    retry: false,
  });
  const analyticsQuery = useQuery({
    queryKey: ["aiAnalytics", days],
    queryFn: () => getAiAnalytics(days),
    retry: false,
  });
  const account = accountQuery.data;
  const events = usageQuery.data?.items ?? [];
  const { totals, daily } = aggregateUsage(events);
  const maxTotal = Math.max(1, ...totals.map((t) => t.success + t.failed));
  const maxDaily = Math.max(1, ...daily.map((d) => d.count));
  const analytics = aggregateAnalytics(
    analyticsQuery.data?.configured ? analyticsQuery.data.rows : [],
  );
  const maxModelCost = Math.max(1e-9, ...analytics.models.map((m) => m.usage));
  const maxDailyCost = Math.max(
    1e-9,
    ...analytics.dailyCost.map((d) => d.usage),
  );

  return (
    <main className="page-stack">
      <div>
        <Link
          className="-ml-1 inline-flex min-h-11 items-center gap-1 pr-3 text-sm font-medium text-link"
          to="/settings"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" /> 설정
        </Link>
        <h1 className="page-title">AI 사용량</h1>
      </div>

      {account ? (
        <section aria-label="계정 사용액" className="surface">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-bold">OpenRouter 계정 사용액</h2>
            {account.isFreeTier ? (
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                Free tier
              </span>
            ) : null}
          </div>
          <dl className="mt-3 grid grid-cols-3 gap-3 text-center">
            <div>
              <dt className="text-xs text-secondary">오늘</dt>
              <dd className="mt-1 font-semibold">
                {formatUsd(account.usageDaily)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-secondary">이번 주</dt>
              <dd className="mt-1 font-semibold">
                {formatUsd(account.usageWeekly)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-secondary">이번 달</dt>
              <dd className="mt-1 font-semibold">
                {formatUsd(account.usageMonthly)}
              </dd>
            </div>
          </dl>
          {account.limit !== null ? (
            <p className="mt-3 text-xs text-secondary">
              한도 {formatUsd(account.limit)} 중 잔여{" "}
              {formatUsd(account.limitRemaining ?? 0)}
            </p>
          ) : null}
          <a
            className="mt-1 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-link"
            href="https://openrouter.ai/activity"
            rel="noreferrer"
            target="_blank"
          >
            모델별 비용 상세는 OpenRouter Activity에서 →
          </a>
        </section>
      ) : null}

      <div className="flex gap-2">
        {dayOptions.map((option) => (
          <Chip
            active={days === option}
            key={option}
            onClick={() => setDays(option)}
          >
            {option}일
          </Chip>
        ))}
      </div>

      {analytics.models.length > 0 ? (
        <section aria-label="모델별 비용" className="surface">
          <h2 className="font-bold">모델별 비용·토큰 (OpenRouter)</h2>
          <ul className="mt-3 space-y-3">
            {analytics.models.map((model) => (
              <li key={model.model}>
                <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
                  <span className="min-w-0 truncate font-medium">
                    {modelLabel(model.model)}
                  </span>
                  <span className="text-xs tabular-nums text-secondary">
                    {formatUsd(model.usage)} · {model.tokens.toLocaleString()}{" "}
                    토큰 · {model.requests.toLocaleString()}회
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-violet-500"
                    style={{ width: `${(model.usage / maxModelCost) * 100}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
          <ul className="mt-4 space-y-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
            {analytics.dailyCost.map((day) => (
              <li className="flex items-center gap-3 text-sm" key={day.date}>
                <span className="w-24 shrink-0 text-secondary">{day.date}</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-violet-500"
                    style={{
                      width: `${(day.usage / maxDailyCost) * 100}%`,
                    }}
                  />
                </div>
                <span className="w-20 shrink-0 text-right text-xs text-secondary">
                  {formatUsd(day.usage)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="모델별 사용량" className="surface">
        <h2 className="font-bold">모델별 호출</h2>
        {totals.length === 0 ? (
          <p className="mt-3 text-sm text-secondary">
            아직 기록된 사용량이 없어요.
          </p>
        ) : (
          <ul className="mt-3 space-y-3">
            {totals.map((total) => {
              const sum = total.success + total.failed;
              return (
                <li key={total.model}>
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
                    <span className="font-medium">
                      {modelLabel(total.model)}
                    </span>
                    <span className="text-xs text-secondary">
                      성공 {total.success} · 실패 {total.failed}
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-blue-500"
                      style={{ width: `${(sum / maxTotal) * 100}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section aria-label="일별 사용량" className="surface">
        <h2 className="font-bold">일별 호출</h2>
        <ul className="mt-3 space-y-2">
          {daily.map((day) => (
            <li className="flex items-center gap-3 text-sm" key={day.date}>
              <span className="w-24 shrink-0 text-secondary">{day.date}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                <div
                  className="h-full rounded-full bg-blue-500"
                  style={{ width: `${(day.count / maxDaily) * 100}%` }}
                />
              </div>
              <span className="w-8 text-right text-secondary">{day.count}</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="최근 이벤트" className="surface">
        <h2 className="font-bold">최근 이벤트</h2>
        <ul className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800">
          {events.slice(0, 20).map((event) => (
            <li
              className="flex items-center gap-2 py-2.5 text-sm"
              key={event.id}
            >
              <div className="min-w-0 flex-1 sm:flex sm:items-center sm:gap-3">
                <p className="truncate sm:order-1">{modelLabel(event.model)}</p>
                <p className="text-xs tabular-nums text-secondary sm:w-32 sm:shrink-0">
                  {new Date(event.createdAt).toLocaleString("ko-KR", {
                    month: "long",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                    hourCycle: "h23",
                  })}
                </p>
              </div>
              {event.isByok === null ? null : (
                <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                  {event.isByok ? "BYOK" : "크레딧"}
                </span>
              )}
              {event.status === "success" ? (
                <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs text-green-700 dark:bg-green-950 dark:text-green-200">
                  성공
                </span>
              ) : (
                <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs text-red-700 dark:bg-red-950 dark:text-red-200">
                  실패{event.errorCode ? ` ` : ""}
                  {event.errorCode ? (
                    <span className="ml-1">{event.errorCode}</span>
                  ) : null}
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
