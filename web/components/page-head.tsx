import type { ReactNode } from "react";
import { type IconName, Tile } from "@/components/icon";
import {
  SearchAction,
  type SearchActionKind,
} from "@/components/search-action";
import { SkipTarget } from "@/components/skip-target";

// Every page's head, one frame for the site (docs/layout.md, Page
// head): a band in the brand's surface tint, the full width of the window,
// straight under the header, holding what comes before the content: an
// address page's breadcrumbs (t400), the h1 (on a
// module's page with the module's icon on its tile), a lead paragraph and
// the page's first action, the way back to the search (SearchAction).
// PageFrame (components/page-frame.tsx) puts it in the two-thirds column,
// the content on white after it, then the footer's band. site.scss .app-band.

/** GOV.UK's heading classes, by size. */
const CLASSES = { l: "govuk-heading-l", xl: "govuk-heading-xl" } as const;

/** PageHead's props, PageFrame's too (components/page-frame.tsx). */
export type PageHeadProps = {
  title: ReactNode;
  /** A module's icon beside the h1 (components/icon.tsx). */
  icon?: IconName;
  lead?: ReactNode;
  /** GOV.UK's heading size: xl on the home page only. */
  size?: "l" | "xl";
  /** The band's first line: an address page's breadcrumbs. */
  crumbs?: ReactNode;
  /** The band's last line: the way back to the home page's search. */
  search?: SearchActionKind;
};

export function PageHead({
  title,
  icon,
  lead,
  size = "l",
  crumbs,
  search,
}: PageHeadProps) {
  const heading = (
    <>
      {icon && <Tile name={icon} />}
      {title}
    </>
  );
  return (
    <div className="app-band">
      {crumbs}
      {/* The skip link's target: the h1 (components/skip-target.tsx). */}
      <SkipTarget as="h1" className={CLASSES[size]}>
        {heading}
      </SkipTarget>
      {lead && <p className="govuk-body-l">{lead}</p>}
      {search && <SearchAction kind={search} />}
    </div>
  );
}
