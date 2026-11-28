import Link from "next/link";
import { Fragment } from "react";
import { DayWord } from "@/components/day-word";
import { Bins } from "@/components/waste-bins";
import type { Group, Part } from "@/lib/hub";

// A module's lines (lib/hub.ts Part): text, links, bins, IMGW's tags and a
// line's day („Pojutrze: poniedziałek, 30 listopada”,
// components/day-word.tsx), for the address page's sections and the module
// subpages.

/** A line's parts as text, links, bins (a row of small ones), tags and days. */
export function Parts({ parts }: { parts: Part[] }) {
  return parts.map((part, i) => {
    // A fixed sequence, never reordered; its texts may repeat (" ").
    const key = `${i}`;
    if (typeof part === "string") return <Fragment key={key}>{part}</Fragment>;
    if ("bins" in part) {
      return <Bins key={key} pickups={part.bins} size="small" />;
    }
    if ("day" in part) return <DayWord key={key} day={part.day} form="line" />;
    // The site's own pages navigate client-side (next/link); a source's
    // page elsewhere is a plain link.
    const text = (
      <>
        {part.text}
        {part.hidden && (
          <span className="govuk-visually-hidden"> {part.hidden}</span>
        )}
      </>
    );
    return part.href.startsWith("/") ? (
      <Link key={key} href={part.href} className="govuk-link">
        {text}
      </Link>
    ) : (
      <a key={key} href={part.href} className="govuk-link">
        {text}
      </a>
    );
  });
}

// Lines of a group close under each other (GOV.UK's spacing 2); a group's
// last keeps the paragraph's gap (spacing 4, as govuk-body).
const CLOSE = "govuk-!-margin-bottom-2";

/** A module's status: its groups of lines, a paragraph each, bins a row. */
export function Status({ groups }: { groups: Group[] }) {
  return groups.flatMap((lines, g) =>
    lines.map((line, i) => {
      const last = i === lines.length - 1;
      // A fixed sequence, never reordered; its texts may repeat.
      const key = `${g}-${i}`;
      if (line.length === 1 && typeof line[0] !== "string" && "bins" in line[0])
        return (
          <div key={key} className={last ? "govuk-!-margin-bottom-4" : CLOSE}>
            <Parts parts={line} />
          </div>
        );
      return (
        <p key={key} className={last ? "govuk-body" : `govuk-body ${CLOSE}`}>
          <Parts parts={line} />
        </p>
      );
    }),
  );
}
