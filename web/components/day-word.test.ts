import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { capitalised, dayLine, dayWord, todayInWarsaw } from "../lib/dates.ts";
import { DayWord } from "./day-word.tsx";
import { PageDay } from "./page-day.tsx";

// The day word as the server renders it (components/day-word.tsx): for the
// Warsaw day of the request's instant, so in the HTML, never a skeleton.
// Around Warsaw midnight, on an ordinary night and on both DST nights. The
// words are lib/dates.ts's (dayWord, dayLine): read from there.
const html = (at: string, day: string, form: "line" | "badge") =>
  renderToStaticMarkup(
    createElement(
      PageDay,
      { day: todayInWarsaw(new Date(at)) },
      createElement(DayWord, { day, form }),
    ),
  );
const text = (markup: string) => markup.replace(/<[^>]+>/g, "");

test("line: dayLine for the page's Warsaw day, over both DST midnights", () => {
  const cases: Array<[string, string, string]> = [
    // 23:59 CEST on Saturday, then 0:00 on Sunday (25 Oct, CEST to CET).
    ["2026-10-24T21:59:00Z", "2026-10-25", "2026-10-24"],
    ["2026-10-24T22:00:00Z", "2026-10-25", "2026-10-25"],
    // 23:59 CET on Sunday, the 25-hour day over: Monday.
    ["2026-10-25T22:59:00Z", "2026-10-26", "2026-10-25"],
    ["2026-10-25T23:00:00Z", "2026-10-26", "2026-10-26"],
    // 28 Mar 2027, CET to CEST, and the 23-hour day's end.
    ["2027-03-27T22:59:00Z", "2027-03-28", "2027-03-27"],
    ["2027-03-27T23:00:00Z", "2027-03-28", "2027-03-28"],
    ["2027-03-28T21:59:00Z", "2027-03-29", "2027-03-28"],
    ["2027-03-28T22:00:00Z", "2027-03-29", "2027-03-29"],
  ];
  for (const [at, day, today] of cases)
    assert.equal(html(at, day, "line"), dayLine(day, today));
  // Tomorrow, then today, across the change.
  assert.equal(
    html("2026-10-24T21:59:00Z", "2026-10-25", "line"),
    capitalised(
      `${dayWord("2026-10-25", "2026-10-24")}: niedziela, 25 października`,
    ),
  );
});

test("badge: the same word, capitalised, strong for today and tomorrow", () => {
  const badge = (day: string) =>
    text(html("2026-11-10T12:00:00Z", day, "badge"));
  // The comma and its space for screen readers, then the badge's space.
  for (const day of ["2026-11-10", "2026-11-11", "2026-11-12", "2026-11-14"])
    assert.equal(
      badge(day),
      `,  ${capitalised(dayWord(day, "2026-11-10") ?? "")}`,
    );
  // Past a week, or before today: no badge.
  assert.equal(badge("2026-11-18"), "");
  assert.equal(badge("2026-11-09"), "");
  const tone = (day: string) =>
    html("2026-11-10T12:00:00Z", day, "badge").match(
      /class="(app-badge[^"]*)"/,
    )?.[1];
  assert.equal(tone("2026-11-10"), "app-badge app-badge--strong");
  assert.equal(tone("2026-11-11"), "app-badge app-badge--strong");
  assert.equal(tone("2026-11-12"), "app-badge");
});

test("no page day (outside PageDay): the date alone, no word", () => {
  const bare = (form: "line" | "badge") =>
    renderToStaticMarkup(createElement(DayWord, { day: "2026-10-25", form }));
  assert.equal(bare("line"), dayLine("2026-10-25", ""));
  assert.equal(bare("badge"), "");
});
