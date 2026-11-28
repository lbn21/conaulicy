// The rows' times (components/rows/*): „od 8:00 do ok. 16:00”, the end's
// day named when it is not the start's; continued (started on an earlier
// day), the start's day named too: „od 9 listopada, 20:00” (a day inside
// a sentence: its day and month, lib/dates.ts).
import { dayLabel, dayMonthTime, warsawDay } from "@/lib/dates";
import type { Span } from "@/lib/upcoming";

export function fromTo(span: Span, continued: boolean): string {
  const start = continued
    ? `od ${span.from ? dayMonthTime(Date.parse(span.start)) : dayLabel(warsawDay(Date.parse(span.start)), null, { weekday: false })}`
    : span.from
      ? `od ${span.from}`
      : "";
  const endDay = span.endDay === span.day ? "" : `${span.until}, `;
  const end = span.to
    ? `do ${endDay}${span.about ? "ok. " : ""}${span.to}`
    : "";
  return [start, end].filter(Boolean).join(" ");
}
