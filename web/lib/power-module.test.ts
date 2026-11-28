import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { capitalised, noneOf, WHERE } from "./hub.ts";
import { MODULES } from "./modules.ts";
import { ours, type PgeFeed, parseOutages } from "./pge-feed.ts";
import { derivedOurs, FAILURE_ID, NO_RANGES_ID } from "./pge-fixture.ts";
import {
  PGE_PAGE,
  type Power,
  power,
  powerNotices,
  powerPage,
  powerUpcoming,
} from "./power-module.ts";
import { onDay } from "./timeline.ts";
import { testPlace } from "./water-fixture.ts";
import { ZUK_PLACES } from "./zuk-places.generated.ts";

// 11 Nov 2026, 17:52 in Warsaw: the derived Lubaczów failure (16:03 to
// 18:15) is on; the real planned outages (17-20 Nov) are to come.
const NOW = Date.parse("2026-11-11T16:52:00Z");
const MIN = 60_000;

const FEED: PgeFeed = {
  fetchedAt: new Date(NOW).toISOString(),
  items: ours(
    parseOutages(derivedOurs(), () => {}),
    ZUK_PLACES,
    () => {},
  ),
};

const village = (id: string, name: string, kind = "wies") =>
  testPlace({
    id,
    kind: kind as "wies",
    name,
    label: name,
    area: name,
    group: id,
    gmina: "Lubaczów (gmina)",
    localityId: id,
    streetId: null,
  });
const BASZNIA = village("0605950", "Basznia Górna");
const MALCE = village("0605973", "Malce", "czesc_wsi");
const HUTA = village("0606100", "Huta Kryształowa");
const TOWN = village("0972447", "Lubaczów", "miasto");
const ASNYKA = testPlace({
  id: "0972447-00470",
  name: "ul. Adama Asnyka",
  label: "ul. Adama Asnyka, Lubaczów",
  streetId: "0972447-00470",
});
const ZUKI = testPlace();

/**
 * The module at `place`: the copy stored `storedAgo` minutes before `now`;
 * PGE's checks failing `failingAgo` minutes (null: going well).
 */
const at = (
  place = BASZNIA,
  {
    storedAgo = 0,
    failingAgo = null as number | null,
    now = NOW,
    feed = FEED,
  } = {},
) =>
  power(
    {
      feed,
      failingSince: failingAgo === null ? null : now - failingAgo * MIN,
      changedAt: now - storedAgo * MIN,
    },
    place,
    now,
  ) as Power;

const uuids = (data: Power) => data.cuts.map((cut) => cut.uuid.slice(0, 8));

test("the rule: a locality's own outages, its parts' village's street-less ones, never others'", () => {
  // Basznia Górna: its own three (whole-village, two-range, envelope).
  assert.deepEqual(uuids(at(BASZNIA)), ["4497d8b9", "6fbd5cfd"]);
  // Malce, a part of Basznia Górna: its own address in 4497d8b9 and
  // the village's street-less 6fbd5cfd.
  assert.deepEqual(uuids(at(MALCE)), ["4497d8b9", "6fbd5cfd"]);
  assert.deepEqual(
    at(MALCE).cuts[0].where.map((w) => w.name),
    ["Basznia Górna", "Malce"],
  );
  // Huta Kryształowa: its three; the revoked one kept for the subpage.
  assert.deepEqual(uuids(at(HUTA)), ["f76971d9", "77d6b8f2", "4497d8b9"]);
  // A street: only its street's; the town's page: every street's, named.
  assert.deepEqual(uuids(at(ASNYKA)), [FAILURE_ID.slice(0, 8)]);
  assert.deepEqual(at(ASNYKA).cuts[0].where, [
    { name: "ul. Adama Asnyka", numbers: "23, 52, 58A" },
  ]);
  assert.deepEqual(
    at(TOWN).cuts[0].where.map((w) => w.name),
    ["ul. Adama Asnyka", "ul. Jasna"],
  );
  // Another street of the town: none.
  assert.deepEqual(uuids(at(ZUKI)), []);
});

test("the timeline: a row per range, revoked never; a failure's end an estimate", () => {
  const huta = powerUpcoming(at(HUTA));
  // f76971d9's two ranges, 4497d8b9's two; 77d6b8f2 revoked: none.
  assert.deepEqual(
    huta.map((item) => [item.span.day, item.span.from, item.span.to]),
    [
      ["2026-11-17", "8:30", "9:30"],
      ["2026-11-17", "14:30", "15:30"],
      ["2026-11-20", "8:00", "9:00"],
      ["2026-11-20", "19:00", "20:00"],
    ],
  );
  assert.ok(
    huta.every(
      (item) =>
        item.module === "prad" && "emergency" in item && !item.emergency,
    ),
  );
  assert.equal(
    huta[0].second,
    "Huta Kryształowa, tylko pod niektórymi numerami – sprawdź w szczegółach.",
  );
  // No numbers at all: the place alone.
  const whole = powerUpcoming(at(BASZNIA)).find(
    (item) => item.span.from === "9:00",
  );
  assert.equal(whole?.second, "Basznia Górna.");
  // The failure: on now, „ok.” its end.
  const [failure] = powerUpcoming(at(ASNYKA));
  assert.equal("emergency" in failure && failure.emergency, true);
  assert.equal(failure.span.about, true);
  assert.equal(failure.span.to, "18:15");
});

test("a failure in the latest copy: shown whatever the copy's age or its estimated end, until a copy without it", () => {
  const failure = (data: Power) => uuids(data).includes(FAILURE_ID.slice(0, 8));
  for (const ago of [0, 15, 60, 240]) {
    assert.ok(failure(at(ASNYKA, { storedAgo: ago })), `stored ${ago} min`);
    assert.ok(
      failure(at(ASNYKA, { storedAgo: ago, failingAgo: ago })),
      `failing ${ago} min`,
    );
  }
  // A later copy no longer lists it: gone.
  const without = {
    ...FEED,
    items: FEED.items.filter((item) => item.uuid !== FAILURE_ID),
  };
  assert.ok(!failure(at(ASNYKA, { feed: without })));
  // PGE's estimated end (18:15) passed, still listed: still on, in the
  // view, on the timeline's day and as the banner's failure on now.
  const late = Date.parse("2026-11-11T19:30:00Z");
  const overdue = at(ASNYKA, { now: late });
  assert.ok(failure(overdue));
  const [item] = powerUpcoming(overdue);
  assert.equal(item.span.about, true);
  assert.equal(item.span.to, "18:15");
  assert.deepEqual(
    onDay(powerUpcoming(overdue), "2026-11-11", late).map((e) => e.item),
    [item],
  );
  // The next morning, its estimated end yesterday, still listed: still on
  // today (t431: the day's end > from no longer drops it), not tomorrow.
  const nextDay = Date.parse("2026-11-12T08:00:00Z");
  const items = powerUpcoming(at(ASNYKA, { now: nextDay }));
  assert.deepEqual(
    onDay(items, "2026-11-12", nextDay).map((e) => [e.item, e.continued]),
    [[items[0], true]],
  );
  assert.deepEqual(onDay(items, "2026-11-13", nextDay), []);
  // The next copy without it: gone.
  assert.ok(!failure(at(ASNYKA, { now: late, feed: without })));
});

test("a planned outage past its scheduled end: gone, still listed or not", () => {
  const planned = (now: number) =>
    at(HUTA, { now }).cuts.map((cut) => cut.uuid.slice(0, 8));
  // f76971d9: 17 Nov, 8:30-9:30 and 14:30-15:30 (Warsaw).
  assert.ok(planned(Date.parse("2026-11-17T14:29:00Z")).includes("f76971d9"));
  assert.ok(!planned(Date.parse("2026-11-17T14:30:00Z")).includes("f76971d9"));
});

test("a planned range over: gone; the day's later one stays", () => {
  const after = Date.parse("2026-11-17T09:00:00Z");
  assert.deepEqual(
    powerUpcoming(at(HUTA, { now: after })).map((i) => i.span.from),
    ["14:30", "8:00", "19:00"],
  );
});

test("no dateRanges: the whole startAt-stopAt, one row", () => {
  const cut = at(BASZNIA).cuts.find((c) => c.uuid === NO_RANGES_ID);
  assert.deepEqual(cut?.ranges, [
    { start: "2026-11-20T09:00:00+01:00", end: "2026-11-20T20:00:00+01:00" },
  ]);
});

test("PGE's checks failing: the outages still shown, the notice with PGE's page; never for the copy's age; unreadable", () => {
  assert.deepEqual(powerNotices(at(HUTA)), []);
  assert.deepEqual(powerNotices(at(HUTA, { storedAgo: 600 })), []);
  for (const ago of [10, 300]) {
    const failing = at(HUTA, { failingAgo: ago });
    assert.equal(failing.cuts.length, 3);
    const [[notice]] = powerNotices(failing);
    assert.equal(typeof notice[0], "string");
    assert.deepEqual(notice.slice(1), [
      { href: PGE_PAGE, text: "stronie PGE Dystrybucji" },
      ".",
    ]);
  }
  const unreadable = power("unreadable", HUTA, NOW);
  assert.equal(
    unreadable?.notice,
    "Nie udało się nam sprawdzić przerw w dostawie prądu.",
  );
  assert.equal(power(null, HUTA, NOW), null);
  // Nothing here, fresh: the plain empty line.
  assert.deepEqual(powerPage(at(ZUKI)).empty, [
    `${capitalised(noneOf("prad", WHERE.address))}.`,
  ]);
});

/** The /prad subpage's body, as Details renders it. */
const subpage = (data: Power) =>
  renderToStaticMarkup(createElement(MODULES.prad.Details, { data })).replace(
    /<svg\b.*?<\/svg>/g,
    "<svg/>",
  );

test("/prad: a day each, a chip per window, the kind's badge, our names, PGE's numbers verbatim", () => {
  const html = subpage(at(HUTA));
  assert.match(
    html,
    /<dd class="govuk-summary-list__value"><ul class="app-chips"><li class="app-chip"><svg\/>[^<]*8:30[^<]*9:30[^<]*<\/li><li class="app-chip"><svg\/>[^<]*14:30[^<]*15:30[^<]*<\/li><\/ul><\/dd>/,
  );
  // The kind a badge alone: planned in the module's tone.
  assert.match(
    html,
    /<dd class="govuk-summary-list__value"><strong class="app-badge app-badge--mod">[^<]+<\/strong><\/dd>/,
  );
  // PGE's numbers verbatim.
  assert.match(
    html,
    /<dd class="govuk-summary-list__value">\., 0, 1, 2, 3, 3\/1, 4, 4\/1, 5, 6, DZ 17\/18, DZ 17\/20<\/dd>/,
  );
  // The revoked one: a muted badge, then the kind and PGE's note.
  assert.match(
    html,
    /<dd class="govuk-summary-list__value"><strong class="app-badge">[^<]+<\/strong> [^<]+Prace zostały przełożone\.<\/dd>/,
  );
  // Only this place's addresses; on a part, its village's too, each
  // named with its numbers.
  assert.doesNotMatch(html, /Basznia|Podlesie/);
  assert.match(
    subpage(at(MALCE)),
    /Basznia Górna: 100, 100119, [^;]+; Malce: 1</,
  );
  // The source: PGE's public page, and the check's time.
  assert.match(
    html,
    /<div class="govuk-inset-text"><p class="govuk-body-s app-quiet govuk-!-margin-bottom-2">[^<]*<a href="https:\/\/pgedystrybucja\.pl\/wylaczenia\/aktualne-przerwy-w-dostawie-energii" class="govuk-link">[^<]+<\/a>[^<]*<\/p><p class="govuk-body-s app-quiet govuk-!-margin-bottom-2">[^<]*11\.11,\u00a017:52[^<]*<\/p>/,
  );
  // No calendar and no AI note: PGE's data is read, not guessed.
  assert.doesNotMatch(html, /role="button"|govuk-warning-text/);
  const failure = subpage(at(ASNYKA));
  assert.match(failure, /16:03[^<]*18:15/);
  assert.match(
    failure,
    /<dd class="govuk-summary-list__value"><strong class="app-badge app-badge--alert"><svg\/>[^<]+<\/strong><\/dd>/,
  );
  assert.match(failure, />23, 52, 58A</);
  // PGE gives no numbers: the street still named, with a line of its own.
  assert.match(subpage(at(TOWN)), /ul\. Jasna: [^<;]+/);
});
