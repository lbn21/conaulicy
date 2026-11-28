import Link from "next/link";
import { FieldLink } from "@/components/field-link";
import { Tile } from "@/components/icon";
import { NOW_TILES, type NowTileDef } from "@/components/now-tiles";
import { SourceNote } from "@/components/subpage-parts";
import { MODULE_IDS } from "@/lib/address-routes";
import { dayRange, todayInWarsaw } from "@/lib/dates";
import { UNCHECKED } from "@/lib/hub";
import type { LiveReads } from "@/lib/live-reads";
import { LIST } from "@/lib/locale";
import { liveSources } from "@/lib/modules";
import type { NowTileData } from "@/lib/now-panel";
import { type Window, windowOf } from "@/lib/window";

// „Teraz w gminie” on the home page's hero (docs/layout.md): a tile per
// entry of NOW_TILES (components/now-tiles.ts), gmina-wide, for the
// site's 7-day window (lib/window.ts, the address page's), prerendered
// with the page (app/page.tsx), re-rendered when what it shows changes
// (lib/page-refresh.ts; the window with each Warsaw day). Every tile is
// one NowTile: the module's icon on its tile and its label, an optional level tag, the value, the window it
// counts and an optional action (a field on the page, or the module's
// gmina-wide page, /woda and /prad); no link off the site (the
// sources are linked in the note under the tiles; t398). The tiles wrap in
// one row by their content (site.scss .app-now__tiles: flex-wrap, a
// minimum width from GOV.UK's spacing, the last row's tiles share it);
// only a tile with an active alert (featured) takes a whole row.

const HEADING = "Teraz w gminie";

/** An action to a field on the page (FieldLink), not to a page (<Link>). */
const isField = (href: string): href is `#${string}` => href.startsWith("#");

/** One tile, from its definition and its read (null: not read now). */
export function NowTile({
  def,
  data,
}: {
  def: Pick<NowTileDef, "icon" | "label" | "action">;
  data: NowTileData | null;
}) {
  const value = data?.value ?? UNCHECKED;
  const muted = !data || data.empty;
  return (
    <li
      className={[
        "app-now__tile app-mod",
        `app-mod--${def.icon}`,
        data?.featured && "app-now__tile--wide",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <p className="govuk-body-s app-now__label">
        <Tile name={def.icon} />
        {def.label}
      </p>
      {data?.tag && (
        <p
          className={`govuk-body-s app-now__tag app-warning--${data.tag.level}`}
        >
          {data.tag.text}
        </p>
      )}
      <p
        className={
          muted ? "govuk-heading-m app-now__value--empty" : "govuk-heading-m"
        }
      >
        {value}
      </p>
      {data && <p className="govuk-body-s">{data.note}</p>}
      {def.action && (
        <p className="govuk-body-s">
          {isField(def.action.href) ? (
            <FieldLink
              className="govuk-link govuk-link--inverse"
              href={def.action.href}
            >
              {def.action.text}
            </FieldLink>
          ) : (
            <Link
              className="govuk-link govuk-link--inverse"
              href={def.action.href}
            >
              {def.action.text}
            </Link>
          )}
        </p>
      )}
    </li>
  );
}

/** The panel's head: its heading and the days it counts. */
function Head({ dates }: { dates: string }) {
  return (
    <div className="app-now__head">
      <h2 id="teraz" className="govuk-heading-m app-now__title">
        {HEADING}
      </h2>
      <p className="govuk-body-s">{`Lubaczów i gmina, ${dates}`}</p>
    </div>
  );
}

/** The tiles as given, in one wrapping row; for the panel and its tests. */
function NowTiles({
  tiles,
}: {
  tiles: Array<{ def: NowTileDef; data: NowTileData | null }>;
}) {
  return (
    <ul className="app-now__tiles">
      {tiles.map(({ def, data }) => (
        <NowTile key={def.id} def={def} data={data} />
      ))}
    </ul>
  );
}

/** What the panel shows: the window and every tile's read (nowData). */
export type NowData = { range: Window; reads: Array<NowTileData | null> };

/**
 * Every tile's read at once, at the reads' clock (a read that fails:
 * null, its tile says so), plain JSON: the home page caches it with itself.
 */
export async function nowData(live: LiveReads): Promise<NowData> {
  const range = windowOf(todayInWarsaw(new Date(live.now)));
  const reads = await Promise.all(
    NOW_TILES.map((def) =>
      def.read(range, live).catch((error: Error) => {
        console.error(`now panel, ${def.id}: ${error.message}`);
        return null;
      }),
    ),
  );
  return { range, reads };
}

/**
 * The panel, prerendered with the home page: its head, the tiles, the
 * sources and, for the live ones, when their data last changed.
 */
export function NowPanel({ data: { range, reads } }: { data: NowData }) {
  const tiles = NOW_TILES.map((def, i) => ({ def, data: reads[i] }));
  const read = tiles.filter((t) => t.data !== null);
  // The sources in the modules' order (MODULE_IDS), as the freshness line
  // and the address page list them; the tiles keep their own (t443).
  const sources = MODULE_IDS.flatMap(
    (id) => read.find(({ def }) => def.id === id)?.def.sources ?? [],
  );
  return (
    <section aria-labelledby="teraz" className="app-now">
      <Head dates={dayRange(range.from, range.to)} />
      <NowTiles tiles={tiles} />
      <SourceNote
        source={
          sources.length > 0 && (
            <>
              {"Źródła: "}
              {LIST.formatToParts(sources.map((s) => s.text)).map((part) => {
                const source = sources.find((s) => s.text === part.value);
                return source ? (
                  <a
                    key={source.href}
                    className="govuk-link govuk-link--inverse"
                    href={source.href}
                  >
                    {part.value}
                  </a>
                ) : (
                  part.value
                );
              })}
              .
            </>
          )
        }
        fresh={liveSources(
          Object.fromEntries(
            read.map(({ def, data }) => [def.id, data?.changedAt ?? null]),
          ),
        )}
      />
    </section>
  );
}
