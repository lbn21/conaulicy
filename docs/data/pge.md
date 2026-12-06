# PGE power outages

What the site reads from PGE Dystrybucja's PowerOutage API and how, and where it shows it: on the address page (a row per outage in „Najbliższe 7 dni”), on its subpage `/adres/<id>/prad`, and every outage of the gmina on `/prad` (`web/lib/gmina-outages.ts`, the same file and rules, docs/layout.md). Code:

- `web/lib/pge-feed.ts`: fetch, parse, area, file;
- `web/lib/pge-cron.ts`: the cron step;
- `web/lib/power-module.ts`: what an address shows;
- `web/lib/place-match.ts`: the matching rule, shared with water.

The row and the subpage are the water's, made generic: `web/components/rows/outage.tsx`, `web/components/outage-page.tsx` and `web/lib/outage-view.ts`. Fixtures are in `web/lib/pge-fixture.ts`; the dev mock is `web/lib/pge-mock.ts`.

## Endpoint and limits

`GET https://power-outage.gkpge.pl/api/power-outage?regionIdentifier=49` (PowerOutage API 1.0.1), header `X-Auth-Token: $PGE_API_TOKEN`.

- **Region:** 49 is RE Tomaszów Lubelski, which covers both our gminas.
- **Token and limit:** the token is personal, limited to 60 requests an hour, and set in Vercel by the Tech Lead. Nobody else holds it, and it is never logged or put in a message.
- **Requests:** one per cron run, with a 10 s timeout. A try that fails in a passing way (a 404, a 5xx, a timeout or a network error) is tried again within the same run, after 1 s and then 3 s, at most 3 tries in all (`RETRY_DELAYS_MS`, `fetchOutages`, `web/lib/pge-feed.ts`). A 401, 403 or 429 is never tried again. The worst case is 3 × 10 s + 4 s a run and 12 requests an hour, leaving room for a manual `curl` of the cron.
- **The 404 node:** since 14 Nov 2026 about a fifth of PGE's answers to the right URL are Go's stock 404 (body `404 page not found`, `text/plain`, no `X-Nginx-Cache`), from one node behind PGE's load balancer. Good answers are JSON with `X-Nginx-Cache`. That is why a 404 counts as passing. The balancer picks the node per TCP connection: over a kept-alive connection every request gets the same node, all 200 or all 404, so a retry over the pooled connection meets the same bad node (in the logs, every first-try 404 also failed tries 2 and 3). Each try therefore opens its own connection: its own undici `Agent` (`pipelining: 0`, no keep-alive, `allowH2: false`: HTTP/1.1), destroyed when the try ends, before the wait (`fetchOutages`). `undici` is a direct dependency only for that `Agent`; the request itself is Node's own `fetch`, which speaks undici 7's handler API, so from undici 8 on the `Agent` reaches it through undici's `Dispatcher1Wrapper` (without it every try fails: `invalid onRequestStart method`).
- **Terms:** PGE's docs say using the API is free, and that it is meant for local portals and administration to publish outage notices.

The answer is a JSON array. `[]` means there are no outages, and it is valid. Every other answer is an upstream failure:

- something that is not an array (an object, or HTML that does not parse);
- a non-2xx status;
- a timeout.

## Fields

| Field | Use |
|---|---|
| `uuid` | `uuid` |
| `type` | 2 is `planned` (the default the API lists), 1 is `failure`; any other type skips the item and is logged |
| `dateRanges[]` | `ranges`: when the power is really off. One outage can have two (08:00–09:00 and 19:00–20:00) |
| `startAt`, `stopAt` | used only when `dateRanges` is missing or empty, as one range. That is longer than the real off-time, the safe side, and it is logged (`no-date-ranges`) because `dateRanges` is undocumented |
| `revoked`, `revokedDescription` | `revoked`, `revokedNote` |
| `addresses[].teryt.citySym` | `simc` (7 digits) |
| `addresses[].teryt.streetSymUl` | `ulic` (5 digits), or null when PGE names no street |
| `addresses[].numbers` | `numbers`: PGE's list as given, never parsed |
| `updatedAt`, else `createdAt` | `updatedAt` |

Nothing else is kept. Not `coordinates`, and not PGE's names (`cityName`, `streetName` „ul. Czereśnie”): the pages name places from TERYT, per the TERYT rule. A malformed item is skipped and logged, and never fails the feed. Malformed means a bad time, no uuid, an end not after its start, or an address without a valid SIMC or ULIC.

## Times

The API's times carry no zone. They are Warsaw wall time (`Y-m-d H:i:s`), read with `warsawToIso` as IMGW's. In the doubled hour (the last Sunday of October), a start takes the earlier instant and an end the later one, so an outage is never shown shorter than announced. A time skipped in March moves forward an hour.

## Area

An address is ours when its `citySym` is one of our TERYT localities (`ZUK_PLACES`: both gminas' town, villages and village parts). If its street is not in our ULIC snapshot for that SIMC, the address is dropped and logged (`street-unknown`, codes only), so a stale snapshot shows in the logs. An outage is kept when at least one address is ours, and only our addresses are kept. `communeCode` is not used: PGE drops TERYT's type digit, so 180901 and 180904 are ambiguous across gminas.

## Matching an address

There is one rule for water and power (`matches`, `web/lib/place-match.ts`). An address applies to a place when its locality is the place's locality and either PGE names no street, or names the place's street. A locality's own page also gets its streets' outages. A village part also gets its village's street-less outages, as water's cuts.

- **House numbers are shown, never filtered.** PGE's lists are enumerations with junk (`"., 0, 3/1, DZ 17/18, SKLEP"`, `"46i 48"`, `"100119"`), and say nothing about numbers that are absent (new houses, plots). Water filters by number because its ranges are written by people („23–47”) and parse cleanly. Here, a hidden outage is the expensive error.
- **The timeline row** says where (TERYT names) and, when PGE lists numbers, „tylko pod niektórymi numerami – sprawdź w szczegółach”. It never prints the list.
- **The subpage** prints the list verbatim under „Numery domów według PGE”. Several places in one outage are each named, with „PGE nie podaje numerów” where PGE gives none.

## Failures and revoked notices

- **A failure:** shown as long as the latest copy lists it, whatever its end, which is only PGE's estimate („ok. HH:MM”): on the address page, `/prad`, the timeline and the „Teraz trwa awaria” banner (an estimated end never ends an item: overdue, it is on today, also the day after its estimate; `shownIn`, `web/lib/timeline.ts`); gone once a later copy no longer lists it. A planned outage ends at its scheduled end. Never by the copy's age.
- **Revoked:** never in the timeline. On `/prad` it stays, with a grey tag „Odwołana” and PGE's note, until its time is over. Someone who saw it earlier can then see it was called off.
- **An item gone from the feed** is gone from the site. It is a live feed with no history, as IMGW's.

## The cron and the store

The ZUK cron (`/api/cron/zuk`, every 15 minutes) runs PGE as one of its live steps, beside IMGW. It has no cron of its own. Each live step is `{ key, run }` (`handleZukCron`, `web/lib/zuk-cron.ts`), with its own catch and its own key in `status/checks.json`. Both run through one step runner (`runLiveFeed`, `web/lib/live-cron.ts`): fetch, keep ours, then write `pge/outages.json` (`{ version, fetchedAt, items }`) only when the items changed.

A failure leaves the file as it was and records `pge: { ok: false, attemptAt }`, keeping `checkedAt`. The log names the class:

- `auth-error`: 401/403, or no token, in which case nothing is sent. This is the one to alert on.
- `rate-limited`: 429.
- `fetch-error`: anything else.

The run fails only if every try did; the notice, the file and the checks are then as for any failure. Around it the log has:

- `{ pge: "retry", attempt, status }` or `{ pge: "retry", attempt, error }`: a try that will be repeated.
- `{ pge: "http-error", attempts, status, contentType, nginxCache, body }`: the final HTTP error, with PGE's `Content-Type`, whether `X-Nginx-Cache` was there, and at most 120 characters of the body. Never the token or the headers we send.
- `attempts` on the good run's line (`{ pge: "run", changed, items, attempts }`), only when the list took more than one try.

The pages never ask PGE. They read the file and the status file per request, through the Blob's CDN (`web/lib/live-reads.ts`), when a page is re-rendered: the cron re-renders the pages whose view changed (`web/lib/page-refresh.ts`): the address page and `/prad` of the places an outage concerns, the gmina-wide `/prad`, and the home page if its count moved. A good run shows within about 2 minutes, and a new outage is on the site at most about 16 minutes after PGE publishes it. Vercel Cron runs only on production, so Previews never spend the quota.

## Honest states

These follow IMGW's rule (`liveNotice`, `web/lib/live-status.ts`): the latest copy is shown as it is, whatever its age. The notice goes in the address page's inset and on `/prad`, followed by „Aktualne znajdziesz na stronie PGE Dystrybucji.”:

- **PGE's checks failing:** the outages still shown, with „Od 9:52 nie udało się nam pobrać danych PGE. Pokazujemy ostatnie, jakie mamy.” (since when they fail);
- **store unreadable:** „Nie udało się teraz sprawdzić przerw w dostawie prądu.”, and no PGE time in the small print;
- **no file yet:** „Nie udało się sprawdzić przerw w dostawie prądu.” (`unchecked`).

## Attribution

PGE Dystrybucja is credited on `/prad`'s source line: „Źródło: PGE Dystrybucja.”, then the freshness line („Bez zmian od …”, when PGE's items last changed). It links PGE's public page of current outages, https://pgedystrybucja.pl/wylaczenia/aktualne-przerwy-w-dostawie-energii (`PGE_PAGE`, `web/lib/power-module.ts`), the „Aktualne przerwy w dostawie energii” link in pgedystrybucja.pl's own menu. `/o-projekcie` links it too.

## Configuration and the dev mock

- **`PGE_API_TOKEN`:** the token. Unset means no request is sent, and every run is a failure.
- **`PGE_API_URL`** (optional): a base URL; unset means `https://power-outage.gkpge.pl`. A value starting with `mock:` answers from the fixtures through the same fetch, parse and file path, without any network. That covers the cron's fetch (a token is still needed: without `X-Auth-Token` the mock answers 401, as PGE does) and the pages' two files (`mockFiles`). Neither needs Blob.

| Value | Answer |
|---|---|
| `mock:none` | `[]` |
| `mock:real` | the real region-49 list of 11 Nov 2026, trimmed to 7 items (5 in gmina Lubaczów, one in Oleszyce, one Cieszanów street), verbatim without `coordinates`; past after 20 Nov |
| `mock:ours` | **derived, not real**: those items with one revoked, one without `dateRanges`, and a real Rzeszów failure moved to ul. Adama Asnyka (23, 52, 58A) and ul. Jasna in Lubaczów, moved to now. The planned ones move by whole days so the first is tomorrow; the failure began in the hour before this one |
| `…?fail=500` / `401` / `429` / `html` / `timeout` | a broken upstream |
| `…?failingAgo=70` | the pages' store as a good run that many minutes back left it, PGE's checks failing since |

For the pages, a failing mock is a store that cannot be read. When `VERCEL_ENV` is `production`, `upstream()` ignores a `mock:` value, logs it and uses the official URL, and the mock refuses to answer.

CI sets `PGE_API_URL: mock:ours`, so the built site never asks PGE (and `MZGKIM_MOCK: "5237"`, MZGKiM's fixture cut moved to the day after tomorrow on the same town street, `web/lib/water-fixture.ts` `mockFile`, gated as PGE's mock: off in production, `web/lib/zuk-store.ts`; so `/woda` there has its actions and calendar), and the a11y, HTML, zoom, title and route checks see a power row on the town street's address page and on its `/prad`. The village's `/prad` (`/adres/0606010/prad`) is the empty state. Unit tests cannot reach the network (`web/scripts/lib/no-network.mjs`).

The raw responses of 11 Nov 2026 are not in git. They are to go to the S3 source archive (`etl/sources.yaml`, origin `pge`) when the Tech Lead uploads them.

## Not done (v1)

- **No `prad.ics`:** failures would churn calendar feeds. `/adres/<id>/prad.ics` is a 404.
- **No „Twój numer jest na liście PGE”:** the site has no house numbers (t416).
