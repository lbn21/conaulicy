import Link from "next/link";
import { SEARCH_ACTION } from "@/lib/static-pages";

/** Which of the action's two forms: the way to find an address, or GOV.UK's "Change" for the page's own. */
export type SearchActionKind = "find" | { change: string };

/**
 * The band's last line (PageHead's `search`): one link to the home page's
 * search, its words from SEARCH_ACTION. The Change form names the address
 * it changes for screen readers only, as GOV.UK's Change links do.
 */
export function SearchAction({ kind }: { kind: SearchActionKind }) {
  return (
    <p className="govuk-body">
      <Link href={SEARCH_ACTION.path} className="govuk-link">
        {kind === "find" ? (
          SEARCH_ACTION.find
        ) : (
          <>
            {SEARCH_ACTION.change}
            <span className="govuk-visually-hidden"> {kind.change}</span>
          </>
        )}
      </Link>
    </p>
  );
}
