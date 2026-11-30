import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PageFrame } from "./page-frame.tsx";

// Every page's frame but the home page's (components/page-frame.tsx): the
// width container, the grid row, the two-thirds column, the head's band
// first, then the content. Structure only, never page copy.

test("PageFrame: container > row > two-thirds > the band, then the content", () => {
  const out = renderToStaticMarkup(
    PageFrame({
      title: "t",
      children: createElement("section", { id: "content" }),
    }),
  );
  assert.match(
    out,
    /^<div class="govuk-width-container"><div class="govuk-grid-row"><div class="govuk-grid-column-two-thirds"><div class="app-band">[\s\S]*<\/div><section id="content"><\/section><\/div><\/div><\/div>$/,
  );
  assert.equal(out.match(/class="app-band"/g)?.length, 1);
});
