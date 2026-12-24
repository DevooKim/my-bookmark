import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatElapsed,
  formatSchedule,
  joinDatetimeLocalValue,
  reminderPresets,
  splitDatetimeLocalValue,
  toDatetimeLocalValue,
} from "./datetime";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("toDatetimeLocalValue", () => {
  it("formats KST wall-clock time, not UTC", () => {
    vi.stubEnv("TZ", "Asia/Seoul");
    // 00:30Z = 09:30 KST — toISOString().slice(0,16) would show 00:30
    expect(toDatetimeLocalValue(new Date("2026-07-10T00:30:00Z"))).toBe(
      "2026-07-10T09:30",
    );
  });

  it("crosses the date boundary in negative-offset zones", () => {
    vi.stubEnv("TZ", "America/New_York");
    // 03:00Z on the 10th = 23:00 on the 9th in EDT (UTC-4)
    expect(toDatetimeLocalValue(new Date("2026-07-10T03:00:00Z"))).toBe(
      "2026-07-09T23:00",
    );
  });

  it("matches UTC when the local zone is UTC", () => {
    vi.stubEnv("TZ", "UTC");
    expect(toDatetimeLocalValue(new Date("2026-07-10T00:30:00Z"))).toBe(
      "2026-07-10T00:30",
    );
  });

  it("round-trips through Date parsing as local time", () => {
    vi.stubEnv("TZ", "Asia/Seoul");
    const instant = new Date("2026-07-10T00:30:00Z");
    const value = toDatetimeLocalValue(instant);
    // datetime-local strings parse as local time, so the instant survives
    expect(new Date(value).getTime()).toBe(instant.getTime());
  });

  it("zero-pads single-digit fields", () => {
    vi.stubEnv("TZ", "UTC");
    expect(toDatetimeLocalValue(new Date("2026-01-02T03:04:00Z"))).toBe(
      "2026-01-02T03:04",
    );
  });
});

describe("formatSchedule", () => {
  // 2026-12-24 (목) 23:00
  const now = new Date(2026, 11, 24, 23, 0);

  it.each([
    [new Date(2026, 11, 24, 23, 30), "오늘 23:30"],
    // 1시간 반 뒤지만 달력으로는 내일이다.
    [new Date(2026, 11, 25, 0, 30), "내일 00:30"],
    [new Date(2026, 11, 23, 9, 0), "어제 09:00"],
    [new Date(2026, 11, 27, 9, 5), "12월 27일 (일) 09:05"],
    [new Date(2027, 0, 2, 20, 0), "2027년 1월 2일 (토) 20:00"],
  ])("formats %s as %s", (date, expected) => {
    expect(formatSchedule(date, now)).toBe(expected);
  });
});

describe("formatElapsed", () => {
  const now = new Date(2026, 11, 24, 12, 0);

  it.each([
    [new Date(2026, 11, 24, 12, 0, 20), "방금 전"],
    [new Date(2026, 11, 24, 11, 1), "59분 전"],
    [new Date(2026, 11, 23, 12, 1), "23시간 전"],
    [new Date(2026, 11, 23, 9, 0), "어제"],
    [new Date(2026, 11, 18, 9, 0), "6일 전"],
    [new Date(2026, 11, 17, 9, 0), "12월 17일"],
    [new Date(2025, 11, 31, 9, 0), "2025년 12월 31일"],
  ])("formats %s as %s", (date, expected) => {
    expect(formatElapsed(date, now)).toBe(expected);
  });
});

describe("reminderPresets", () => {
  const values = (now: Date) =>
    reminderPresets(now).map(({ label, date }) => [
      label,
      toDatetimeLocalValue(date),
    ]);

  it("crosses month and year ends", () => {
    expect(values(new Date(2026, 11, 31, 14, 20))).toEqual([
      ["1시간 뒤", "2026-12-31T15:20"],
      ["오늘 저녁", "2026-12-31T20:00"],
      ["내일 아침", "2027-01-01T09:00"],
      ["일주일 뒤", "2027-01-07T09:00"],
    ]);
  });

  it("drops this evening once it has passed", () => {
    expect(
      values(new Date(2026, 11, 24, 20, 0)).map(([label]) => label),
    ).toEqual(["1시간 뒤", "내일 아침", "일주일 뒤"]);
  });
});

describe("splitDatetimeLocalValue", () => {
  it("splits a datetime-local string into date and time", () => {
    expect(splitDatetimeLocalValue("2026-07-10T09:30")).toEqual({
      date: "2026-07-10",
      time: "09:30",
    });
  });

  it("returns empty parts for an empty value", () => {
    expect(splitDatetimeLocalValue("")).toEqual({ date: "", time: "" });
  });
});

describe("joinDatetimeLocalValue", () => {
  it("recombines date and time", () => {
    expect(joinDatetimeLocalValue("2026-07-10", "09:30")).toBe(
      "2026-07-10T09:30",
    );
  });

  it("returns empty string when either part is missing", () => {
    expect(joinDatetimeLocalValue("", "09:30")).toBe("");
    expect(joinDatetimeLocalValue("2026-07-10", "")).toBe("");
  });

  it("round-trips with splitDatetimeLocalValue", () => {
    const value = "2026-01-02T03:04";
    const { date, time } = splitDatetimeLocalValue(value);
    expect(joinDatetimeLocalValue(date, time)).toBe(value);
  });
});
