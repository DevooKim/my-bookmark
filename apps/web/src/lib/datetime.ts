// datetime-local inputs take local wall-clock strings (YYYY-MM-DDTHH:mm);
// Date#toISOString is UTC and would shift the shown time by the tz offset.
export function toDatetimeLocalValue(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

// Split a wall-clock datetime-local string into its date (YYYY-MM-DD) and
// time (HH:mm) parts so a custom picker can drive a native date input plus
// separate 24-hour hour/minute controls (native datetime-local honors the
// OS locale's 12/24h clock, which we can't override).
export function splitDatetimeLocalValue(value: string): {
  date: string;
  time: string;
} {
  const [date = "", time = ""] = value.split("T");
  return { date, time };
}

// Recombine a date (YYYY-MM-DD) and time (HH:mm) into a datetime-local string.
// Returns "" when either part is missing so callers can treat it as unset.
export function joinDatetimeLocalValue(date: string, time: string): string {
  if (!date || !time) {
    return "";
  }
  return `${date}T${time}`;
}

// 시각을 뺀 달력 날짜 차이(to - from). 서머타임으로 하루가 23·25시간이어도 반올림으로 맞는다.
function calendarDays(from: Date, to: Date): number {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((end.getTime() - start.getTime()) / 86_400_000);
}

// "12월 27일". 올해가 아니면 연도를 붙인다.
function formatDay(date: Date, now: Date): string {
  return date.toLocaleDateString("ko-KR", {
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
    month: "long",
    day: "numeric",
  });
}

const nearDayFormatter = new Intl.RelativeTimeFormat("ko", { numeric: "auto" });

// 알림 시각: "오늘 23:30", "내일 09:00", "12월 27일 (일) 09:00".
export function formatSchedule(date: Date, now = new Date()): string {
  const { time } = splitDatetimeLocalValue(toDatetimeLocalValue(date));
  const days = calendarDays(now, date);
  if (Math.abs(days) <= 1) {
    return `${nearDayFormatter.format(days, "day")} ${time}`;
  }
  const weekday = date.toLocaleDateString("ko-KR", { weekday: "short" });
  return `${formatDay(date, now)} (${weekday}) ${time}`;
}

// 저장한 때: "방금 전", "3시간 전", "어제", "5일 전", 일주일이 지나면 날짜.
export function formatElapsed(date: Date, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) {
    return "방금 전";
  }
  if (minutes < 60) {
    return `${minutes}분 전`;
  }
  if (minutes < 24 * 60) {
    return `${Math.floor(minutes / 60)}시간 전`;
  }
  const days = calendarDays(date, now);
  if (days < 7) {
    return days === 1 ? "어제" : `${days}일 전`;
  }
  return formatDay(date, now);
}

// 휴대폰에서 날짜·시·분을 일일이 고르지 않도록 한 번에 고르는 알림 시각.
export function reminderPresets(
  now = new Date(),
): { label: string; date: Date }[] {
  const at = (days: number, hour: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour);
  const evening = at(0, 20);
  return [
    { label: "1시간 뒤", date: new Date(now.getTime() + 3_600_000) },
    ...(evening > now ? [{ label: "오늘 저녁", date: evening }] : []),
    { label: "내일 아침", date: at(1, 9) },
    { label: "일주일 뒤", date: at(7, 9) },
  ];
}
