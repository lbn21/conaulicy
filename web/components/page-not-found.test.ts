import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import NotFound from "../app/not-found.tsx";
import { SEARCH_ACTION } from "../lib/static-pages.ts";
import { CONTACT_HREF } from "./contact-link.tsx";
import { NOT_FOUND_HOME, NOT_FOUND_METADATA } from "./page-not-found.tsx";

// GOV.UK's page not found pattern (components/page-not-found.tsx): only
// the h1 in the band; on white, plain govuk-body lines, the last two the
// link home and the contact address. Structure only, never its words.

const out = renderToStaticMarkup(createElement(NotFound));
const band = /<div class="app-band">([\s\S]*?)<\/div>/.exec(out)?.[1] ?? "";
const after = out.slice(out.indexOf(band) + band.length + "</div>".length);
const paragraphs = after.match(/<p\b[^>]*>[\s\S]*?<\/p>/g) ?? [];

test("the 404: only its h1 in the band, the page's title", () => {
  assert.match(band, /^<h1 [^>]*class="govuk-heading-l"[^>]*>([^<]+)<\/h1>$/);
  const h1 = /<h1 [^>]*>([^<]+)<\/h1>/.exec(band)?.[1];
  assert.equal(h1, NOT_FOUND_METADATA.title);
});

test("the 404: four govuk-body lines on white, the link home, then the contact", () => {
  assert.equal(paragraphs.length, 4);
  for (const p of paragraphs) assert.match(p, /^<p class="govuk-body">/);
  assert.equal(
    paragraphs[2],
    `<p class="govuk-body"><a class="govuk-link" href="${NOT_FOUND_HOME.path}">${NOT_FOUND_HOME.text}</a></p>`,
  );
  assert.ok(paragraphs[3].includes(`href="${CONTACT_HREF}"`));
  assert.equal(out.split("<a ").length, 3);
});

test("the 404: no lead, search action, field or breadcrumbs", () => {
  assert.ok(!out.includes("govuk-body-l"));
  assert.ok(!out.includes(SEARCH_ACTION.find));
  assert.ok(!out.includes(SEARCH_ACTION.change));
  assert.ok(!/<input|<form|govuk-breadcrumbs/.test(out));
  assert.ok(!out.includes("404"));
});
