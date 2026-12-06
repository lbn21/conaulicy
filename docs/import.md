# Unattended import

A GitHub Actions workflow checks the sources in `etl/sources.yaml`. Today that is one domain, waste: the town's and the gmina's published schedules. Every new schedule file is read once by Grok and goes to a person in a review pull request, with the original shown inline, even when every check passes; nothing from it applies until the PR is merged. A merged review's dates go live on their own once they pass the date rules. Anything else doubtful opens a GitHub issue instead, and nothing is applied. People only step in when an issue or a review PR opens.

- Workflow: `.github/workflows/import.yml`. It runs on GitHub-hosted runners with no approval gates. It talks to Neon, S3 (through an OIDC role), the xAI API (Grok), the GitHub API (issues and review PRs), the private Vercel Blob store (the dataset snapshot), the site's `/api/revalidate`, and the source sites themselves.
- **Neon is the import's alone.** The site reads no database: every page, route, cron and build reads the dataset snapshot the import publishes to Blob (docs/database.md, "The dataset snapshot"). A data change reaches the site only through a new snapshot.
- Code: `web/scripts/import/`.
  - `core/` is shared by every domain: the run loop (`run.ts`), config, HTTP retries, watched pages, issues and review PRs, the events diff, batches and revert.
  - `waste/` is the waste domain: detectors and the one extractor (`adapters.ts`), the prompts (`prompts.ts`), the xAI call (`xai.ts`, through `web/lib/zuk-ai.ts`, shared with the water reader), the literal checks, validation and review content (`lib.ts`), its checks (`check.ts`) and its hooks into the core (`index.ts`: config rules, the `gminy.schedule_url` sync, database rows, issue wording).
  - `domains.ts` registers the domains.
- Config: **`etl/sources.yaml`**, the one config. A schema (`etl/sources.schema.json`) checks it, and `npm run config:check` fails CI if anything derived from it has drifted. That covers `docs/data/sources.md`, `web/lib/config.generated.ts` (footer features and public schedule pages), and the adapter types.

## What a run does

For each source in `etl/sources.yaml`:

1. **Detect.** The detector asks the WordPress REST API for the files: `wp-media` reads the city page's attachments, and `wp-post-files` reads the PDFs linked from the gmina's newest yearly post. If the API fails after retries, the run falls back to the watched pages and records `detected_via = page`. If both fail, the run fails and opens an issue.
2. **Watch.** The run hashes the schedule links in each watched page's content block, not the whole HTML, because the city page embeds a live calendar. A new link that detection didn't pick up stops the apply and opens an issue. The fix is a config change: adapt the source, or add the link to `ignore`.
3. **Fetch and archive.** Only files with a new media id or date are downloaded. A new file (new SHA-256) goes to `s3://conaulicy-sources-aaed02/sources/<origin>/<fetch date>/<file>` and into the `source_files` table (decision: the archive manifest for new files is that table; `docs/data/sources.md` lists only the initial archive).
4. **Extract.** One extractor, `waste-ai`, for both sources (`extract: { type: waste-ai, layout: gmina | miasto }`). Code never parses, strips or cleans source text or the model's text: Grok reads, the code only checks literally what it returned, and a person reviews every new schedule. A problem with a reading is fixed in the prompt, with a dry run, never in code.
   - **The image.** A gmina PDF is rendered to one PNG (`pdftoppm -r 150 -png -singlefile`, at most 60 s per call; no text layer is read). It must have one page: the page count is the number of pages `pdftoppm` renders, so more than one fails the file ("N pages, expected 1"). A city JPG is sent as is.
   - **One reading.** Grok 4.7 (`grok-4.7`, reasoning medium: `ZUK_MODEL` and `ZUK_EFFORT` in `web/lib/zuk-ai.ts`) through the xAI API, `XAI_API_KEY`, the same client as the water reader: one user message, the prompt and then the image inline (`detail: high`); no system message, no temperature, no `response_format`, exactly as the reviewed dry run. Timeout 300 s, no retries in the client; a failed call fails the file (an issue), and the next run tries again. Model, tokens, cost and time are logged per file, never the prompt, image or key.
   - **The prompts** (`waste/prompts.ts`): Jakub's instruction text per layout, verbatim, then one line per listed place from the TERYT snapshot (`web/lib/zuk-places.generated.ts`): the gmina's villages (`<SIMC> <name>`, kind `wies` only) or the town's streets (`<SYM_UL> <CECHA> <name>`), sorted by name. Tests pin the sha256 of both instruction parts and both assembled prompts, so a change to either (or to the snapshot) fails on purpose and needs a new dry run.
   - **Literal checks** (`checkReply`): the reply is `JSON.parse`d as given (prose or a fence around it is "reply is not JSON"); exact keys and types as the prompt's shape; `month_header === months[month - 1]`; each city date's `above` is null or a date of the band directly above in the same month (null in the top band); every place id is null or one of the ids sent; sector null for the gmina and the file name's for the city; the year the file name's; `unplaced` empty. Rows are built structurally (`rows[row][month - 1]` gets the day). Each finding is a line in the review PR; none is ever fixed by code. These checks catch a reading that contradicts itself, not one that is wrong and consistent (the 2026 S2 dry run read the bulky 16 September under October, with a matching `above`): that is what the review is for.
   - **Places by id only.** The ids Grok chose are compared with the zone's members in the database (`localities.id` of its villages, `streets.teryt` of its town streets): on the file but not in the zone, in the zone but not on the file, and places with no id (never guessed). The import never changes membership.
   - No database connection is held through the extraction: the reading takes minutes, and Neon closes an idle connection. The run reconnects for the next query (`core/db.ts`). A dropped connection is retried once, except inside the apply transaction, which is lost and fails the source. A failure goes the normal way (a `failed` row and an issue), never a crash.
5. **Validate.** The domain checks each file. For waste, the thresholds live in `domains.waste.validate`:
   - every date is in the schedule year;
   - each row keeps its usual weekday, unless a public holiday explains the move or the date is approved in `etl/review/approvals.yaml`;
   - dates per fraction stay within a sane range of last year;
   - always, whatever `validate` enables: no month has more dates than the street PDF holds, and no date more fractions (`MONTH_DAYS`, `DAY_MARKS` in `web/lib/pdf-grid.ts`, the 2026 data's maxima); a bigger schedule blocks the file until the bounds grow (and `check-pdf` with them), never clipped on the PDF;
   - who the zone serves is never decided here: the places' lists above go into the review PR (`validate: members`).
   - no source, no display: an event without an http(s) source url or a `checkedAt` day (`web/lib/event-source.ts`, the rule the page, PDF and ICS apply too) is a finding in the review PR, or a problem that blocks the file; it is never imported. The one-off `db:import` refuses to write any such event.
6. **Apply.** The diff for the file's scope (zone and year) is written in one transaction, logged row by row in `import_changes` under a batch id.
7. **Publish.** At the end of every run that may write (`apply`; not `dry-run` or `extract-only`), whatever happened to each source, the dataset snapshot is built from the database (read-only) and published if its content changed (`web/scripts/lib/dataset.ts`): a batch, a file's `lastSeenAt`, a district. An unchanged dataset writes nothing. 65 s later (the Blob CDN) the site decides (`POST /api/revalidate`, `web/lib/dataset-sync.ts`): the same place set (ids, labels, renames) as the deployed build, `revalidateTag("dataset", "max")` (every page and file built from the snapshot served stale once, re-rendered in the background) and a pre-warm; another place set, the Vercel Deploy Hook, never a revalidation: the new deployment builds every page, list, sitemap and redirect from the snapshot. `DEPLOY_HOOK_URL` missing then: the run fails loudly. The smoke check reads the waste subpage until it shows the new date (a deploy: skipped). The zuk cron re-renders the pages whose view changed, by digest (`web/lib/page-refresh.ts`); a changed dataset's pages are re-rendered by the dataset tag first, then again by digest on the next cron run.

If the snapshot cannot be published (no `BLOB_READ_WRITE_TOKEN`, the Blob store down, a read the import role may not make), the run fails with an issue (key `dataset`), the database keeps the run's changes and the site keeps the previous snapshot; the next good publish closes the issue. Fix the cause, then run the workflow with mode `snapshot`.

Each run writes one `import_runs` row per source: status `no_change`, `applied`, `needs_review` or `failed`, plus counts, batch id, error and the Actions run URL. Then comes the **dead-man switch**, for each domain that opts in with `domains.<domain>.coverageMinDays` (waste: 21): while any of its zones' last date is closer than that, one issue stays open (key `coverage:<domain>`). Every waste run also syncs `gminy.schedule_url` from `sources[].page`. If the gmina publishes a newer yearly post, an issue asks for the one-line config change.

**Issues** carry a hidden key, one open issue per problem, and nobody gets email beyond GitHub's own notifications. The next run that no longer sees the problem closes the issue with a comment.

## Review pull requests

Every new schedule goes to a person (`core/review.ts`, waste content in `waste/check.ts`). The rule:
- A file whose sha256 has no merged review gets **one blocking review PR**, even when every check passes and the reading equals the database. Nothing from it applies until a person merges the PR.
- A normal run does not extract a settled file at all. `force_extract` extracts it too, even when it matches the database. Every file that is extracted, with or without `force_extract`, goes through the same steps, in this order, before any xAI call:
  1. Its sha256 has a merged review in `etl/review` (the checkout): the merged YAML replaces the reading and applies. No xAI call, no new PR.
  2. Its sha256 has an **open** review PR, or a **merged** one that is not in the checkout yet: not read again. No xAI call, and the PR is left exactly as it is.
  3. Its sha256 has a **rejected** review PR (closed without merging) read with the **same prompt, model and reasoning effort** as now: not read again. No xAI call, the PR is left as it is, and the database keeps its dates.
  4. Otherwise it is read once by Grok and gets a review PR. That includes a sha256 whose only rejected reviews were read with another prompt, model or effort, or do not record all three (older reviews may record none, or no effort): the run logs the rejected PR and opens a new one. A missing field matters only for a rejected review: an open or merged one counts whatever its marker records, so nothing is read again for it.
- **What a review was read with** is recorded in every PR: the prompt's sha256, the model asked (`grok-4.7`) and the reasoning effort (`medium`, `ZUK_EFFORT` in `web/lib/zuk-ai.ts`). The prompt's sha256 is of the whole text sent to the model: the request has one text part, the prompt, which already holds the TERYT list (the villages by SIMC, the town's streets by ULIC), so a change to that list is a prompt change. The image is the only other input; the file has its own sha256. They are a line in the body and part of its hidden marker, `<!-- import-review: <source>/<stem> sha256:<file> prompt:<prompt sha256> model:<model> effort:<effort> -->`, which the run compares literally with the current values; a marker without one of them counts as another reading. So after a prompt, model or effort change, a file whose review was rejected is read again.
- **Only in a run that extracts it.** A normal run does not extract a settled file (one already in the database), so after a prompt, model or effort change an unchanged file is read again only with `force_extract=true`. That is deliberate: the change alone never costs an xAI call per file. A new or changed file (a new sha256) is extracted by every run anyway.

The PR is opened by `dry-run` and `apply` runs (it is not a database write), never by `extract-only`.

- **Body (Polish):** the file's URL on the source site, its SHA-256, the model asked, the reasoning effort and the prompt's SHA-256, and the run link; the model, tokens and cost; sector and year as read against the file name; the literal checks' findings; a table of every row and month with the reading's days, the month header as read and the database's days, differences marked; the dates Grok could not place (`unplaced`); the three places' lists; the date rules' findings (weekdays, holidays, counts); Grok's reply as given; then the original image inline (full size, clickable) from its public URL on the source site, the one the import downloaded. A PDF is linked.
- **Diff:** one file, `etl/review/<source>/<file stem>.yaml`: the reading's dates (month by month, easy to edit in "Files changed"), sector, year and the places as returned (information only: membership comes only from the database). A reply without the expected shape pre-fills no dates. YAML, not JSON, so `check-tracked-data` keeps JSON off main as before.
- **Merge = approve.** The next run reads that file instead of calling Grok, but only for the file whose `sha256` it names: if the source publishes a new version, the reviewed file is ignored and a new review opens. The merged file gets the same literal checks (keys, sector, year, integer days, place ids) and the date rules before it applies.
- **Close = reject.** The database keeps its dates; the same version of the file is not reviewed again while the prompt, model and effort stay the same. A changed prompt, model or effort reads it again, with a new review PR (step 4 above), in a run with `force_extract` if the file is settled.
- **One PR per file:** the branch is `import-review/<source>/<file stem>`. While its PR is open, a run updates only the body (a person's edits to the YAML are kept); a new version of the file rewrites the branch. A version whose merged review applies closes a stale review of another version as superseded.
- **The image is never in git (decision).** The body embeds the source site's public URL; GitHub's camo proxy fetches and serves it, so it renders on the web and in the mobile app. No source file is pushed to any branch. When the body is written, the import fetches that URL (with `import.retries`): if it now serves another SHA-256, or cannot be fetched, the body says the image may differ from the reviewed version. The SHA-256 is the authority.
- **The bot only force-pushes `import-review/*` branches,** never `main` or anyone else's branch. Vercel skips them: `web/vercel.json` turns deployments off for `import-review/**`.
- **CI does not run on these PRs:** they are opened with `GITHUB_TOKEN`, which by GitHub's design triggers no workflows. That is fine: the next import checks the reviewed file (literal checks, weekdays, holidays, counts) before applying it.
- **Needs** the workflow's `contents: write` and `pull-requests: write`, and the repository setting "Allow GitHub Actions to create and approve pull requests" (Settings → Actions → General). Without it the run fails with an issue naming that setting.

**Self-healing:**
- A file whose sha256 already has a review PR (open, merged but not in the checkout yet, or rejected for the same prompt, model and effort) is not read again: no xAI call, and its PR is left exactly as it is. It applies as soon as its review is merged. A held file holds its whole source: nothing from that source applies until all its reviews are merged (the PR says so).
- A failed source is retried by the next run.
- Network calls retry with backoff (`import.retries`).

**Schedule:** there is no GitHub schedule: `schedule` events never fired in this repo. Vercel Cron starts it daily at 04:17 UTC: `/api/cron/import` (`web/lib/import-cron.ts`, production only) dispatches `import.yml` with `mode=apply`, using the `IMPORT_DISPATCH_TOKEN` env var. It can still be dispatched by hand (Actions → import → Run workflow).

**How the trigger calls it:**
- `POST https://api.github.com/repos/lbn21/conaulicy/actions/workflows/import.yml/dispatches`
- Headers: `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`.
- Body: `{"ref":"main","inputs":{"mode":"apply"}}` (no `force_extract`; it defaults to `false`). Without `mode` the run is `extract-only` and changes nothing.
- Token: fine-grained, this repo only, permission Actions: read and write; stored only in the trigger's secrets.
- Concurrency `group: import` queues a second dispatch behind a running one; nothing runs in parallel.

**Adding a source or a domain:** see the RUNBOOK below.

## Secrets and access

| What | Where | Scope |
|---|---|---|
| `IMPORT_DATABASE_URL` | Actions secret | Neon role `conaulicy_import`: reads places and zones, writes `events`, `gminy.schedule_url` and the import tables, nothing else |
| `XAI_API_KEY` | Actions secret | waste schedules only: Grok reads each new file, only inside Actions |
| `REVALIDATE_SECRET` | Actions secret | `POST /api/revalidate` |
| `BLOB_READ_WRITE_TOKEN` | Actions secret, passed to the Import step in modes `apply`, `snapshot` and `rollback` (and `web/.env.local` for `db:import`, `db:redirect`, `import:revert` and `dataset:*` by hand) | the site's private Blob store: the dataset snapshot (`dataset/v/*`, `dataset/current.json`) |
| AWS | OIDC role `conaulicy-import-gha` (`archive.role`), no keys | `s3:PutObject`/`GetObject` on `sources/*`, `s3:ListBucket` on the bucket; only `lbn21/conaulicy` `main` |

## RUNBOOK

**Run it by hand.** Actions → import → Run workflow, from `main`. Pick a mode:
- `extract-only`: no database and no review PR. It extracts every detected file through the same steps 1 to 4 as above (one xAI call per file it reads) and prints the literal checks' and date rules' findings; it exits 1 on any. A file it does not read because of its review PR (steps 2 and 3) is printed as `held, not read:` with the reason and the PR, never as `ok`, and the summary counts them.
- `dry-run`: compares with the database, opens the review PRs, and writes only the `import_runs` row.
- `apply`: the real import, then the dataset snapshot.
- `snapshot`: builds the dataset snapshot from the database (read-only) and publishes it if it changed, then revalidates. After a change the import did not make (`db:districts`, a migration's data), or after a failed publish.
- `rollback` with `version`: points the site back at an older snapshot (below).

`force_extract` extracts files that are already known and settled again, through steps 1 to 4 above: each one read gets a review PR, so a person compares the reading with the database; one with a merged, open, or rejected review of the same prompt, model and effort is not read. After a prompt, model or effort change, this is the only way a settled file is read again. This is how a new year's import is rehearsed. Each read is a paid xAI call. Locally, without the key, use `--read-only` only on files that have merged reviews.

**Revert a batch.** The batch id is in the `import_runs` row and the run log.

```sh
cd web
npm run import:revert -- <batch id> --dry-run   # what would be undone
npm run import:revert -- <batch id>             # undo, one transaction; refuses twice, or if a later batch changed the same events
```

A reverted file stays settled: it is not re-applied until its source publishes a new version. The revert publishes the dataset snapshot as a run does; if that fails it exits 1 with the revert done, and `npm run dataset:publish` (or the workflow's `snapshot`) puts it live.

**Roll the site back to an earlier snapshot.** Every published version stays in the Blob store (`dataset/v/<version>.json`, never overwritten); only the pointer moves. The database is not touched, so the next publish (the next import run) points the site at the database again: fix or revert the data first.

```sh
cd web
npm run dataset:list                               # every version, * the current one
npm run dataset:rollback -- --to <version>         # then revalidates; prints how to undo
```

Or Actions → import → Run workflow, mode `rollback`, `version` set.

**Review PR: a new schedule.** Compare every date in the table with the image in the PR, column by column (a consistent misreading passes every literal check), and read the findings and the places' lists. If the dates are right, merge. If not, fix the days in the YAML under "Files changed", then merge (Jakub OKs). To keep the database as it is, close the PR. Either way the next run (or `apply`) acts on it. If a street or village really joined or left the zone, change the database; the import never does. A finding that keeps coming back is fixed in the prompt, with a dry run.

**Accept a flagged date.** Check it against the source, then add `{ zone_id, date, note }` to `etl/review/approvals.yaml` in a PR. The next run applies the schedule and closes the issue.

**Add or change a source, URL, model or threshold.** Edit `etl/sources.yaml`, run `cd web && npm run config:sync` (it rewrites everything derived), and open a PR. CI checks the schema and drift.

### Adding a new source or domain

- **Another source of an existing kind** (e.g. a third gmina's PDFs): add a `sources` entry with `domain: waste`, the existing `detect` and `extract` types, and its `waste` block (`gmina`, `zone`, `validate`).
- **A new kind of waste source:** write a detector in `web/scripts/import/waste/adapters.ts`, or a new layout (its prompt in `prompts.ts`, a dry run, its rows in `lib.ts`), add its name to the schema enum (`etl/sources.schema.json`), then add a `sources` entry.
- **A new domain** (e.g. IMGW weather warnings, or water and power cuts posted on MZGKiM's RSS or the gmina's site), without touching waste code:
  1. Create `web/scripts/import/<domain>/` exporting a `Domain` (`core/domain.ts`). It needs detectors that return one `Found` per published item, extractors that return that item's events with their scope, `detectFromPages` for when the API is down, `check` with the domain's validations, `rows` (its events as database rows), `configErrors` (its sources' rules beyond the schema) and `fixHint` (how to fix a blocked file, for the issue). Optional: `afterDetect` (e.g. waste keeps `gminy.schedule_url` in step with the config) and `coverageTitle` with `domains.<domain>.coverageMinDays` for the dead-man switch.
  2. Register it in `web/scripts/import/domains.ts`.
  3. In `etl/sources.schema.json`, add its name to `sources.items.domain`, its types to the `detect` and `extract` enums (and its detectors' settings under `detect`), any settings under `domains.<domain>`, and its sources' own block under `sources.items.<domain>`.
  4. Add `domains.<domain>` and its `sources` entries (`domain: <domain>`, with a `<domain>` block if it has one) to `etl/sources.yaml`.
  5. Run `npm run config:sync`. CI fails if a registered domain or type is missing from the schema, or the other way round.
  The core does the rest: fetching, archiving, watched pages, diffing, batches, issues, `import_runs` and revert.

## TERYT reload

Places (streets, villages, village parts) change only through `npm run db:import -- --from <etl out> --teryt <dir>` (`web/scripts/import.ts`), run by hand after the TERYT check's issue, and only as reviewed (`web/scripts/lib/place-review.ts`).

The places are the ETL output's (`--from`). `--teryt` adds none: it only gives each street the ETL already lists its CECHA, NAZWA_1 and NAZWA_2 from the ULIC files, by SIMC and SYM_UL, and leaves localities alone (`withTeryt`, `web/scripts/lib/import-data.ts`):

```ts
const streets = etl.streets.map((s) => {
  const row = byId.get(`${stripPrefix(s.localityId)}-${s.teryt}`);
  if (!row) {
    errors.push(`streets: ${s.id} (SYM_UL ${s.teryt}) is not in TERYT ULIC`);
    return s;
  }
  // …a name the ETL spelled differently is a warning, TERYT's wins
  return { ...s, prefix: row.cecha, nazwa1: row.nazwa1, nazwa2: row.nazwa2 };
});
```

So a street or locality the check reports as new (D) goes live only once the ETL lists it, in its waste zone. A renamed street (a U plus a D, a new SYM_UL) needs the ETL changed too: until then, its old SYM_UL is not in ULIC, and the import fails on that error.

1. **Dry run (the default).** Besides the diff, it plans the places: **added** (each with the waste zone it gets from the ETL's zones: its own, its locality's or its village's, or `split`), **retired** (gone from the input) and **restored** (retired before, listed again). When there is any, it writes `etl/review/teryt/places.yaml` (`--review <file>` elsewhere): the plan with its sha256.
2. **Review PR.** Commit that file on a branch and open a pull request. For each retired place, `replaced_by` is pre-filled only when exactly one new place in the same locality has exactly its name (a rename: TERYT gives a renamed street a new SYM_UL); anything less clear (a like name, two candidates) is `null` with its `candidates`, never guessed. Set `replaced_by` to the new id for a rename, leave `null` for a place that is gone. Merge = approve.
3. **Apply.** `--apply` fetches `origin/main` and applies only the plan its merged `places.yaml` was made for (same sha256): a file only on a branch or in the working tree never counts, and a changed input needs a new review. Then the snapshot is published as after any import.

What `--apply` never does, and what blocks it:
- **No place is deleted.** A retired place keeps its row (`retired_at`, `replaced_by`), its address and its old zone memberships' history; zones and events may still go (`--allow-deletes` over 10%). A retired place changes the place set, so its publish deploys the site (the Deploy Hook, `web/lib/dataset-sync.ts`): the new build answers 308 for `/adres/<id>` and every path under it to `replaced_by` (printed PDFs, QR codes and bookmarks keep working), or, with none, the prerendered 404. A retired place is out of search, `/ulice` and the sitemap.
- **A new place without a waste zone** blocks `--apply` and opens an issue (key `teryt-unzoned:*`): map it in the ETL's zones, dry run again, review again. No place goes live without its schedule.
- **Retiring over 10% of the current places at once** blocks `--apply` (a broken TERYT file or ETL looks like this); after checking, `--allow-mass-retire`.
- A merged review that names a `replaced_by` which is no current place blocks it.

`npm run db:redirect` (`web/scripts/place-redirect.ts`) records a rename found after the reload: it sets a retired place's `replaced_by` (or, for an id deleted before places were kept, a `place_redirects` row), then publishes the snapshot. The TERYT check (`web/scripts/check-teryt.ts`) compares only current places with TERYT, and skips the localities TERYT gives as parts of a town (SIMC `RM` 99, część miasta): no place of ours, so never a change to review. Streets are all compared, those of such a part included, except new squares and roundabouts: a ULIC street that is not ours and whose CECHA is `skwer` or `rondo` is never reported (`terytDiff`, `web/scripts/lib/teryt.ts`, by CECHA only, through `UNLISTED_PREFIXES` in `web/lib/places.ts`, which keeps them out of search for the same reason). Nobody lives there, so they have no bins and get no waste zone, and with no zone the reload could never add one (a new place without a waste zone blocks `--apply`, above). A `plac` is reported, because squares can have buildings. A square or roundabout we already hold is compared like any street.
