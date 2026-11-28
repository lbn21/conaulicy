import { LOCALE } from "./locale.ts";

// The site's one home for dates: every date a resident sees is formatted
// here, by Intl, in Warsaw time (CLAUDE.md, Dates). A calendar day:
// dayLabel („poniedziałek, 30 listopada”, the year only when it is not the
// page's) and its parts (dayParts, for the timeline card and the /smieci
// hero); its relative word: dayWord (Intl's, „dzisiaj” to „za 7 dni”);
// a line that starts with a day: dayLine. Inside a sentence a day is its
// day and month alone („do 27 października, 4:00”). Capitals only at a
// line's start (capitalised).

export const WARSAW = "Europe/Warsaw";

// Making an Intl.DateTimeFormat is slow (locale data), and a schedule page
// formats dozens of dates while it hydrates: each formatter is made once,
// on first use.
let isoDay: Intl.DateTimeFormat | undefined;
let polishDay: Intl.DateTimeFormat | undefined;
let relativeDays: Intl.RelativeTimeFormat | undefined;

/** "przerwa" → "Przerwa": a label at the start of a line (heading, row, badge). */
export const capitalised = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

export type DayParts = {
  weekday: string;
  day: string;
  month: string;
  /** "2027", only when it is not `today`'s year; else null. */
  year: string | null;
};

/**
 * A Warsaw day's parts, Intl's: weekday, day, month (genitive) and, when
 * it is not `today`'s year, the year (`today` null: never, inside a
 * sentence or under a month heading).
 */
export function dayParts(iso: string, today: string | null): DayParts {
  polishDay ??= new Intl.DateTimeFormat(LOCALE, {
    timeZone: WARSAW,
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const parts = polishDay.formatToParts(warsawNoon(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const year = iso.slice(0, 4);
  return {
    weekday: get("weekday"),
    day: get("day"),
    month: get("month"),
    year: today && today.slice(0, 4) !== year ? year : null,
  };
}

/**
 * The site's one day label: "poniedziałek, 30 listopada", "poniedziałek,
 * 4 stycznia 2027" seen from 2026 (dayParts). `weekday: false`, inside a
 * sentence: "30 listopada".
 */
export function dayLabel(
  iso: string,
  today: string | null,
  { weekday = true }: { weekday?: boolean } = {},
): string {
  const parts = dayParts(iso, today);
  const date = `${parts.day} ${parts.month}${parts.year ? ` ${parts.year}` : ""}`;
  return weekday ? `${parts.weekday}, ${date}` : date;
}

/** The last day dayWord names: a week on. */
const WORD_DAYS = 7;

/**
 * Intl's word for `day` seen from `today` (numeric "auto"): "dzisiaj",
 * "jutro", "pojutrze", "za 5 dni", up to a week on; before today, later,
 * or no `today` (""): null.
 */
export function dayWord(day: string, today: string): string | null {
  if (!today) return null;
  const n = Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
  if (n < 0 || n > WORD_DAYS) return null;
  relativeDays ??= new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto" });
  return relativeDays.format(n, "day");
}

/**
 * A line that starts with a day (a heading, a section's first line):
 * "Pojutrze: poniedziałek, 30 listopada"; without a word, "Poniedziałek,
 * 7 grudnia".
 */
export function dayLine(day: string, today: string): string {
  const word = dayWord(day, today);
  const label = dayLabel(day, today);
  return capitalised(word ? `${word}: ${label}` : label);
}

let shortRange: Intl.DateTimeFormat | undefined;

/**
 * Intl's run of days, no weekdays: "11–15 listopada", "29 listopada –
 * 2 grudnia"; Intl adds the years when they differ ("29 grudnia 2026 –
 * 2 stycznia 2027").
 */
export function dayRange(from: string, to: string): string {
  shortRange ??= new Intl.DateTimeFormat(LOCALE, {
    timeZone: WARSAW,
    day: "numeric",
    month: "long",
  });
  return shortRange.formatRange(warsawNoon(from), warsawNoon(to));
}

let monthName: Intl.DateTimeFormat | undefined;

/** A month heading (the PDF): "Październik 2026". */
export function monthTitle(iso: string): string {
  monthName ??= new Intl.DateTimeFormat(LOCALE, {
    timeZone: WARSAW,
    month: "long",
  });
  const month =
    monthName.formatToParts(warsawNoon(iso)).find((p) => p.type === "month")
      ?.value ?? "";
  return `${capitalised(month)} ${iso.slice(0, 4)}`;
}

let clock: Intl.DateTimeFormat | undefined;

/** Warsaw clock time of an instant: "7:05". */
export function clockTime(at: number): string {
  clock ??= new Intl.DateTimeFormat(LOCALE, {
    timeZone: WARSAW,
    hour: "numeric",
    minute: "2-digit",
  });
  return clock.format(at);
}

/** An instant's Warsaw day: "2026-10-25". */
export function warsawDay(at: number): string {
  return todayInWarsaw(new Date(at));
}

/** An instant inside a sentence, its day and time: "25 października, 14:20". */
export function dayMonthTime(at: number): string {
  return `${dayLabel(warsawDay(at), null, { weekday: false })}, ${clockTime(at)}`;
}

let short: Intl.DateTimeFormat | undefined;

/** An instant as "13.11, 17:45" (DD.MM, HH:MM), the freshness lines'. */
export function shortDayTime(at: number): string {
  short ??= new Intl.DateTimeFormat(LOCALE, {
    timeZone: WARSAW,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const parts = short.formatToParts(at);
  const part = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${part("day")}.${part("month")}, ${part("hour")}:${part("minute")}`;
}

let moments: Intl.DateTimeFormat | undefined;

/**
 * Intl's range of two instants (Warsaw day, month and time), split at the
 * dash it puts between them, so a sentence can say „od … do …”: ["11
 * listopada, 10:00", "16:00"], ["11 listopada, 22:00", "12 listopada, 4:00"].
 */
export function momentRange(from: number, to: number): [string, string] {
  moments ??= new Intl.DateTimeFormat(LOCALE, {
    timeZone: WARSAW,
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
  });
  const parts = moments.formatRangeToParts(from, to);
  // The site's one "day, time" style (dayMonthTime), from Intl's parts:
  // the hour without its zero, ", " between the month and the hour.
  const join = (some: Intl.DateTimeRangeFormatPart[]) =>
    some
      .map((part, i) => {
        if (part.type === "hour") return String(Number(part.value));
        if (
          part.type === "literal" &&
          some[i - 1]?.type === "month" &&
          some[i + 1]?.type === "hour"
        )
          return ", ";
        return part.value;
      })
      .join("");
  const end = parts.findIndex((part) => part.source === "endRange");
  // The same minute: Intl gives one moment, no range.
  if (end < 0) return [join(parts), join(parts)];
  return [join(parts.slice(0, end - 1)), join(parts.slice(end))];
}

export function todayInWarsaw(now: Date = new Date()): string {
  isoDay ??= new Intl.DateTimeFormat("en-CA", {
    timeZone: WARSAW,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = isoDay.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function toUtc(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function addDays(iso: string, days: number): string {
  const date = toUtc(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function warsawNoon(iso: string): Date {
  return new Date(`${iso}T12:00:00Z`);
}

let offsetName: Intl.DateTimeFormat | undefined;

/** Warsaw's UTC offset at an instant, in minutes (60 or 120). */
function warsawOffset(at: number): number {
  offsetName ??= new Intl.DateTimeFormat("en-US", {
    timeZone: WARSAW,
    timeZoneName: "longOffset",
  });
  const name =
    offsetName.formatToParts(at).find((p) => p.type === "timeZoneName")
      ?.value ?? "";
  const match = /^GMT([+-])(\d{2}):(\d{2})$/.exec(name);
  if (!match) return 0;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return match[1] === "-" ? -minutes : minutes;
}

const WALL_TIME = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Warsaw wall time without a zone ("2026-10-25 08:00:00") as ISO 8601 with
 * its offset ("2026-10-25T08:00:00+01:00"); null if it is not a real date
 * and time. In the hour that happens twice (the last Sunday of October,
 * 02:00-02:59) "earlier" takes the first, summer-time one and "later" the
 * second; a time skipped in March moves forward an hour either way.
 */
export function warsawToIso(
  wall: string,
  pick: "earlier" | "later" = "earlier",
): string | null {
  const match = WALL_TIME.exec(wall);
  if (!match) return null;
  const [y, mo, d, h, mi, s = "00"] = match.slice(1);
  const asUtc = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  if (
    new Date(asUtc).toISOString().slice(0, 19) !==
    `${y}-${mo}-${d}T${h}:${mi}:${s}`
  )
    return null;
  const fits = [120, 60].filter(
    (offset) => warsawOffset(asUtc - offset * 60_000) === offset,
  );
  const offset = (pick === "later" ? fits.at(-1) : fits[0]) ?? 60;
  return isoWithOffset(asUtc - offset * 60_000);
}

/**
 * Wall time ("2026-10-25 13:00:00") moved by `by` ms of wall clock, as wall
 * time; anything else as it is. For the dev mocks (lib/imgw-mock.ts,
 * lib/pge-mock.ts): whole hours or days keep the clock face.
 */
export function shiftWall(wall: unknown, by: number): unknown {
  const iso = typeof wall === "string" && warsawToIso(wall);
  if (!iso) return wall;
  const moved = new Date(Date.parse(`${iso.slice(0, 19)}Z`) + by);
  return moved.toISOString().slice(0, 19).replace("T", " ");
}

/** An instant as Warsaw ISO 8601 with its offset. */
export function isoWithOffset(at: number): string {
  const offset = warsawOffset(at);
  const local = new Date(at + offset * 60_000).toISOString().slice(0, 19);
  const sign = offset < 0 ? "-" : "+";
  const abs = Math.abs(offset);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return `${local}${sign}${hh}:${mm}`;
}
