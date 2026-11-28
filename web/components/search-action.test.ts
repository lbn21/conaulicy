import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import AccessibilityPage from "../app/dostepnosc/page.tsx";
import NotFound from "../app/not-found.tsx";
import AboutPage from "../app/o-projekcie/page.tsx";
import PrivacyPage from "../app/prywatnosc/page.tsx";
import {
  gminaPower,
  gminaPowerPage,
  gminaWater,
  gminaWaterPage,
} from "../lib/gmina-outages.ts";
import { placeList } from "../lib/places.ts";
import { SEARCH_ACTION } from "../lib/static-pages.ts";
import { bothViews, CHECKED, NOW, testPlace } from "../lib/water-fixture.ts";
import { AllPlaces } from "./all-places.tsx";
import { GminaPage } from "./gmina-outages.tsx";
import { AddressPage } from "./place-page.tsx";

// The band's last action (components/search-action.tsx): one link to the
// home page's search, its words from SEARCH_ACTION, the band's last line
// on every page type that has one, the 404 included; the static pages
// have none. Structure only: the words are read from SEARCH_ACTION.

const html = (page: ReactElement) =>
  renderToStaticMarkup(page).replace(/<svg\b.*?<\/svg>/g, "<svg/>");

/** The band's markup, its own closing tag included (no div inside it). */
const band = (page: string) =>
  /<div class="app-band">[\s\S]*?<\/div>/.exec(page)?.[0] ?? "";

const link = (words: string) =>
  `<p class="govuk-body"><a class="govuk-link" href="${SEARCH_ACTION.path}">${words}</a></p></div>`;

const place = testPlace();
const water = gminaWaterPage(gminaWater(bothViews([], CHECKED, NOW)), []);
const power = gminaPowerPage(
  gminaPower(
    {
      feed: { fetchedAt: NOW.toISOString(), items: [] },
      failingSince: null,
      changedAt: NOW.getTime(),
    },
    NOW.getTime(),
  ),
  [],
);

const FIND: Record<string, () => ReactElement> = {
  "/ulice": () =>
    createElement(AllPlaces, {
      list: placeList(
        [
          {
            id: "0972447-26555",
            prefix: "ul.",
            name: "Żuki",
            localityId: "0972447",
            locality: "Lubaczów",
            localityKind: "miasto",
          },
        ],
        [{ id: "0606010", name: "Dąbrowa", parent: null, gmina: "Lubaczów" }],
      ),
    }),
  "/woda": () =>
    createElement(GminaPage, {
      slug: "woda",
      today: "2026-10-25",
      page: water,
    }),
  "/prad": () =>
    createElement(GminaPage, {
      slug: "prad",
      today: "2026-10-25",
      page: power,
    }),
  "the 404": () => createElement(NotFound),
};

const CHANGE: Record<string, () => ReactElement> = {
  "an address page": () => AddressPage({ place, children: null }),
  "an address subpage": () =>
    AddressPage({
      place,
      caption: place.name,
      heading: place.name,
      icon: "woda",
      children: null,
    }),
};

for (const [name, page] of Object.entries(FIND)) {
  test(`${name}: the band ends with the search action, once`, () => {
    const out = html(page());
    assert.ok(band(out).endsWith(link(SEARCH_ACTION.find)), band(out));
    assert.equal(out.split(SEARCH_ACTION.find).length, 2);
    assert.ok(!out.includes(SEARCH_ACTION.change));
  });
}

for (const [name, page] of Object.entries(CHANGE)) {
  test(`${name}: the band ends with the search action, its Change form`, () => {
    const out = html(page());
    const words = `${SEARCH_ACTION.change}<span class="govuk-visually-hidden"> ${place.name}</span>`;
    assert.ok(band(out).endsWith(link(words)), band(out));
    assert.equal(out.split(SEARCH_ACTION.change).length, 2);
    assert.ok(!out.includes(SEARCH_ACTION.find));
  });
}

test("the static pages: no search action", () => {
  for (const page of [AboutPage, AccessibilityPage, PrivacyPage]) {
    const out = html(createElement(page));
    assert.ok(band(out));
    assert.ok(!out.includes(`href="${SEARCH_ACTION.path}">`), page.name);
  }
});
