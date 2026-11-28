import type { Metadata } from "next";
import Link from "next/link";
import { ContactLink } from "@/components/contact-link";
import { PageHead } from "@/components/page-head";

/** Its H1 and title (GOV.UK: "Page not found"). */
const NOT_FOUND_TITLE = "Nie znaleziono strony";

/** Its one link: to the home page (no search action in its band). */
export const NOT_FOUND_HOME = {
  path: "/",
  text: "Przejdź na stronę główną",
} as const;

/**
 * Every 404's metadata: its title, no description (never the layout's
 * waste blurb), and Next.js's own noindex as the only robots tag (without
 * the layout's index/follow tag next to it).
 */
export const NOT_FOUND_METADATA: Metadata = {
  title: NOT_FOUND_TITLE,
  description: null,
  robots: null,
};

/**
 * GOV.UK's page not found pattern
 * (design-system.service.gov.uk/patterns/page-not-found-pages), for every
 * 404: an unknown path and an unknown address alike. Only the h1 in the
 * band; on white what happened, what to check, the way home and who to
 * write to, all govuk-body.
 */
export function PageNotFound() {
  return (
    <div className="govuk-grid-row">
      <div className="govuk-grid-column-two-thirds">
        <PageHead title={NOT_FOUND_TITLE} />
        <p className="govuk-body">
          Nie ma takiej strony. Może w adresie jest literówka albo link jest
          nieaktualny.
        </p>
        <p className="govuk-body">Sprawdź, czy adres jest wpisany poprawnie.</p>
        <p className="govuk-body">
          <Link href={NOT_FOUND_HOME.path} className="govuk-link">
            {NOT_FOUND_HOME.text}
          </Link>
        </p>
        <p className="govuk-body">
          Jeśli adres jest poprawny, a strony nadal nie ma, napisz do nas:{" "}
          <ContactLink />.
        </p>
      </div>
    </div>
  );
}
