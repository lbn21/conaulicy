"use client";

import { usePageDay } from "@/components/page-day";
import { addDays, capitalised, dayLine, dayWord } from "@/lib/dates";

// A day's relative word (lib/dates.ts dayWord: Intl's „dzisiaj”, „jutro”,
// „pojutrze”, „za 5 dni”), rendered with the page, for the Warsaw day it
// was rendered for (components/page-day.tsx). One word for a day
// everywhere; the forms differ only in where it stands.

/**
 * line: a line that starts with the day („Pojutrze: poniedziałek,
 * 30 listopada”, lib/dates.ts dayLine). badge: the word alone as a badge
 * after a timeline card's date (site.scss .app-badge), strong for today and
 * tomorrow (their only emphasis, t385), muted for later, a comma before it
 * for screen readers only; no word, nothing.
 */
type Form = "line" | "badge";

type Props = {
  /** The Warsaw day, "2026-11-03". */
  day: string;
  form: Form;
};

/** A day's relative word (see Form). */
export function DayWord({ day, form }: Props) {
  const today = usePageDay();
  if (form === "line") return dayLine(day, today);
  const word = dayWord(day, today);
  if (!word) return null;
  return (
    <>
      <span className="govuk-visually-hidden">, </span>{" "}
      <span
        className={
          day <= addDays(today, 1) ? "app-badge app-badge--strong" : "app-badge"
        }
      >
        {capitalised(word)}
      </span>
    </>
  );
}
