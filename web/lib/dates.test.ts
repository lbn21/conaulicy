import assert from "node:assert/strict";
import { test } from "node:test";
import {
  capitalised,
  dayLabel,
  dayLine,
  dayMonthTime,
  dayParts,
  dayWord,
  momentRange,
  todayInWarsaw,
} from "./dates.ts";

// Intl's spaces may be thin or no-break ones: compared as plain spaces.
const range = (from: string, to: string) =>
  momentRange(Date.parse(from), Date.parse(to)).map((s) =>
    s.replace(/\s/g, " "),
  );

test("momentRange: Intl's range split at its dash, for „od … do …”", () => {
  // The same day: the day once, then the end's time alone.
  assert.deepEqual(
    range("2026-11-11T10:00:00+01:00", "2026-11-11T16:00:00+01:00"),
    ["11 listopada, 10:00", "16:00"],
  );
  // Across midnight: both days.
  assert.deepEqual(
    range("2026-11-11T22:00:00+01:00", "2026-11-12T04:00:00+01:00"),
    ["11 listopada, 22:00", "12 listopada, 4:00"],
  );
  // In Warsaw's time, across the change to winter time (Intl pads the
  // hour here; the site's style drops the zero).
  assert.deepEqual(
    range("2026-10-25T01:00:00+02:00", "2026-10-25T05:00:00+01:00"),
    ["25 października, 1:00", "5:00"],
  );
});

test("momentRange: the same minute, one moment twice", () => {
  const [from, to] = range(
    "2026-11-11T10:00:00+01:00",
    "2026-11-11T10:00:30+01:00",
  );
  assert.equal(from, to);
  assert.match(from, /^11 listopada, 10:00$/);
});

test("momentRange: the site's „day, H:MM” style, built from Intl's parts", () => {
  // The same day: a comma after the month, the end's time alone.
  assert.deepEqual(
    range("2026-11-14T14:00:00+01:00", "2026-11-14T18:30:00+01:00"),
    ["14 listopada, 14:00", "18:30"],
  );
  // Across days: both sides with their comma.
  assert.deepEqual(
    range("2026-11-14T14:00:00+01:00", "2026-11-15T20:00:00+01:00"),
    ["14 listopada, 14:00", "15 listopada, 20:00"],
  );
  // An hour before 10: no leading zero, on either side.
  assert.deepEqual(
    range("2026-11-14T07:05:00+01:00", "2026-11-15T08:30:00+01:00"),
    ["14 listopada, 7:05", "15 listopada, 8:30"],
  );
});

// The one day label and the one relative word (CLAUDE.md, Dates), by
// Warsaw days. Intl's outputs, not the site's copy.
const TODAY = "2026-11-28";

test("dayWord: Intl's word from today to a week on, else none", () => {
  const word = (day: string) => dayWord(day, TODAY);
  // Today, tomorrow, the day after.
  assert.equal(word("2026-11-28"), "dzisiaj");
  assert.equal(word("2026-11-29"), "jutro");
  assert.equal(word("2026-11-30"), "pojutrze");
  // +5 days, the week's end, past it.
  assert.equal(word("2026-12-03"), "za 5 dni");
  assert.equal(word("2026-12-05"), "za 7 dni");
  assert.equal(word("2026-12-06"), null);
  // A past day: no word.
  assert.equal(word("2026-11-27"), null);
  // No page day (outside PageDay): no word.
  assert.equal(dayWord("2026-11-28", ""), null);
});

test("dayWord: over the year's turn and both DST changes, by Warsaw days", () => {
  assert.equal(dayWord("2027-01-01", "2026-12-31"), "jutro");
  assert.equal(dayWord("2027-01-02", "2026-12-31"), "pojutrze");
  // 25 Oct 2026 has 25 hours, 28 Mar 2027 23: still one day each.
  assert.equal(dayWord("2026-10-26", "2026-10-25"), "jutro");
  assert.equal(dayWord("2026-10-27", "2026-10-24"), "za 3 dni");
  assert.equal(dayWord("2027-03-29", "2027-03-28"), "jutro");
  assert.equal(dayWord("2027-03-31", "2027-03-26"), "za 5 dni");
  // The page's day itself from an instant around each DST midnight.
  assert.equal(todayInWarsaw(new Date("2026-10-24T21:59:00Z")), "2026-10-24");
  assert.equal(todayInWarsaw(new Date("2026-10-24T22:00:00Z")), "2026-10-25");
  assert.equal(todayInWarsaw(new Date("2026-10-25T22:59:00Z")), "2026-10-25");
  assert.equal(todayInWarsaw(new Date("2026-10-25T23:00:00Z")), "2026-10-26");
  assert.equal(todayInWarsaw(new Date("2027-03-27T22:59:00Z")), "2027-03-27");
  assert.equal(todayInWarsaw(new Date("2027-03-27T23:00:00Z")), "2027-03-28");
  assert.equal(todayInWarsaw(new Date("2027-03-28T21:59:00Z")), "2027-03-28");
  assert.equal(todayInWarsaw(new Date("2027-03-28T22:00:00Z")), "2027-03-29");
});

test("dayLabel: weekday first, lowercase, the year only when it is not today's", () => {
  assert.equal(dayLabel("2026-11-30", TODAY), "poniedziałek, 30 listopada");
  assert.equal(dayLabel("2026-11-27", TODAY), "piątek, 27 listopada");
  // The year's turn: next year's day carries its year, this year's none.
  assert.equal(dayLabel("2027-01-04", TODAY), "poniedziałek, 4 stycznia 2027");
  assert.equal(
    dayLabel("2026-12-31", "2027-01-01"),
    "czwartek, 31 grudnia 2026",
  );
  assert.equal(
    dayLabel("2027-01-04", "2027-01-01"),
    "poniedziałek, 4 stycznia",
  );
  // No page day, or inside a sentence (null): never a year.
  assert.equal(dayLabel("2027-01-04", null), "poniedziałek, 4 stycznia");
  assert.equal(dayLabel("2027-01-04", ""), "poniedziałek, 4 stycznia");
  assert.equal(dayLabel("2027-01-04", null, { weekday: false }), "4 stycznia");
  // DST days are ordinary days.
  assert.equal(
    dayLabel("2026-10-25", "2026-10-25"),
    "niedziela, 25 października",
  );
  assert.equal(dayLabel("2027-03-28", "2027-03-28"), "niedziela, 28 marca");
});

test("dayParts: the label's own parts, for the card and hero layouts", () => {
  const parts = dayParts("2027-01-04", TODAY);
  assert.deepEqual(parts, {
    weekday: "poniedziałek",
    day: "4",
    month: "stycznia",
    year: "2027",
  });
  assert.equal(
    `${parts.weekday}, ${parts.day} ${parts.month} ${parts.year}`,
    dayLabel("2027-01-04", TODAY),
  );
  assert.equal(dayParts("2026-11-30", TODAY).year, null);
});

test("dayLine: the word, then the label; capitalised once, at the start", () => {
  const line = (day: string) => dayLine(day, TODAY);
  assert.equal(line("2026-11-28"), "Dzisiaj: sobota, 28 listopada");
  assert.equal(line("2026-11-29"), "Jutro: niedziela, 29 listopada");
  assert.equal(line("2026-11-30"), "Pojutrze: poniedziałek, 30 listopada");
  assert.equal(line("2026-12-03"), "Za 5 dni: czwartek, 3 grudnia");
  assert.equal(line("2026-12-14"), "Poniedziałek, 14 grudnia");
  assert.equal(line("2026-11-27"), "Piątek, 27 listopada");
  assert.equal(line("2027-01-04"), "Poniedziałek, 4 stycznia 2027");
  // Built from the two, nothing of its own.
  for (const day of ["2026-11-28", "2026-12-03", "2026-12-14", "2027-01-04"]) {
    const word = dayWord(day, TODAY);
    const label = dayLabel(day, TODAY);
    assert.equal(line(day), capitalised(word ? `${word}: ${label}` : label));
  }
});

test("dayMonthTime: inside a sentence, day and month, then the time", () => {
  assert.equal(
    dayMonthTime(Date.parse("2026-10-25T13:20:00Z")).replace(/\s/g, " "),
    "25 października, 14:20",
  );
  // 23:30 UTC on 31 December is already 2027 in Warsaw.
  assert.equal(
    dayMonthTime(Date.parse("2026-12-31T23:30:00Z")).replace(/\s/g, " "),
    "1 stycznia, 0:30",
  );
});
