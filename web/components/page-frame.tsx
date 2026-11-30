import type { ReactNode } from "react";
import { PageHead, type PageHeadProps } from "@/components/page-head";

/**
 * Every page's frame but the home page's (docs/layout.md, The page head):
 * GOV.UK's width container, its grid row and two-thirds column, the page's
 * head (PageHead) and then `children`, the content on white, all in the
 * root layout's <main> (app/layout.tsx).
 */
export function PageFrame({
  children,
  ...head
}: PageHeadProps & { children: ReactNode }) {
  return (
    <div className="govuk-width-container">
      <div className="govuk-grid-row">
        <div className="govuk-grid-column-two-thirds">
          <PageHead {...head} />
          {children}
        </div>
      </div>
    </div>
  );
}
