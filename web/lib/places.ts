// How a place is named and which zone it belongs to. Pure functions, shared
// by the pages (lib/dataset-views.ts) and the importer (localities.search), so
// what search matches is what the page shows.

import type { Locality } from "./data-model.ts";
import { LANG } from "./locale.ts";

export function gminaShortName(name: string): string {
  return name.replace(/\s*\(.*\)$/, "");
}

/**
 * A place's one label, everywhere the site names it (search, the subpages'
 * caption, /ulice, the gmina-wide outages; titles through placeTitle): the
 * most specific part first, then what holds it, comma-separated: a street,
 * then its town or village, "ul. Rynek, Lubaczów"; a village part, then its
 * village,
 * "Smolińce, Lisie Jamy"; a village or the town alone, "Antoniki". No
 * label names the gmina (the whole site is one); only a title adds it.
 */
export function placeLabel(name: string, within: string | null): string {
  return [name, within].filter(Boolean).join(", ");
}

/**
 * A place in its pages' <title>: its label (placeLabel), then, outside the
 * town, its gmina, so that a search result tells this Dąbrowa from every
 * other: "Dąbrowa, gm. Lubaczów", "Smolińce, Lisie Jamy, gm. Lubaczów",
 * "ul. Leśna, Basznia Dolna, gm. Lubaczów"; a town street as its label,
 * "ul. Rynek, Lubaczów". From the locality's TERYT kind and gmina.
 */
export function placeTitle(
  label: string,
  locality: { kind: Locality["kind"]; gmina: string },
): string {
  return locality.kind === "miasto"
    ? label
    : placeLabel(label, `gm. ${gminaShortName(locality.gmina)}`);
}

// Who publishes each gmina's schedule, in the genitive for "harmonogram …":
// in full, for a source link, and short, for a sentence about it.
const SCHEDULE_OWNERS: Record<string, { full: string; short: string }> = {
  "Lubaczów (miasto)": {
    full: "Urzędu Miejskiego w Lubaczowie",
    short: "Urzędu Miejskiego",
  },
  "Lubaczów (gmina)": { full: "Urzędu Gminy Lubaczów", short: "gminy" },
};

/** "harmonogram Urzędu Gminy Lubaczów": a source link names its publisher. */
export function scheduleName(gmina: string): string {
  const owner = SCHEDULE_OWNERS[gmina];
  return owner
    ? `harmonogram ${owner.full}`
    : `harmonogram gminy ${gminaShortName(gmina)}`;
}

/** "gminy", or the town's "Urzędu Miejskiego": "harmonogram …" in a sentence. */
export function scheduleOwner(gmina: string): string {
  return SCHEDULE_OWNERS[gmina]?.short ?? "gminy";
}

/**
 * TERYT's street types (CECHA, the ULIC dictionary) and the word each stands
 * for: one table for labels and search. TERYT names some streets in full,
 * e.g. "os." + "Osiedle Mickiewicza".
 */
export const CECHA_WORDS: Record<string, string> = {
  "ul.": "ulica",
  "al.": "aleja",
  "pl.": "plac",
  skwer: "skwer",
  "bulw.": "bulwar",
  rondo: "rondo",
  park: "park",
  rynek: "rynek",
  szosa: "szosa",
  droga: "droga",
  "os.": "osiedle",
  ogród: "ogród",
  wyspa: "wyspa",
  "wyb.": "wybrzeże",
};

/**
 * A street's name as GUS composes it from ULIC: NAZWA_2 (the beginning,
 * e.g. "Adama") then NAZWA_1 (the key part, e.g. "Asnyka"); the CECHA goes
 * in front (streetName). GUS, zasady implementacji słowników TERYT.
 */
export function terytName(nazwa1: string, nazwa2: string | null): string {
  return nazwa2 ? `${nazwa2} ${nazwa1}` : nazwa1;
}

/** "ul. Adama Asnyka", but "Osiedle Mickiewicza" rather than "os. Osiedle …". */
export function streetName(prefix: string, name: string): string {
  const word = CECHA_WORDS[prefix];
  return word && name.toLowerCase().startsWith(`${word} `)
    ? name
    : `${prefix} ${name}`;
}

/** A place's page. */
export function placePath(id: string): string {
  return `/adres/${encodeURIComponent(id)}`;
}

/** Not offered in search (nobody lives there); a direct link still works. */
export const UNLISTED_PREFIXES = ["rondo", "skwer"];

export type ZoneCandidate = {
  zoneId: string;
  localityId: string;
  streetId: string | null;
};

type ZonePlace = {
  localityId: string;
  parentId: string | null;
  streetId?: string;
};

/**
 * The zone of a street or village: the street's entry, then its
 * locality's, then the parent village's (a village part without an entry
 * of its own takes its village's zone, docs/database.md). A zone covers a
 * whole street or locality: the snapshot holds no house ranges
 * (lib/dataset-schema.ts).
 */
export function pickZone(
  candidates: ZoneCandidate[],
  place: ZonePlace,
): string | null {
  const rank = (c: ZoneCandidate) => {
    if (c.streetId !== null) return c.streetId === place.streetId ? 1 : -1;
    if (c.localityId === place.localityId) return 2;
    if (c.localityId === place.parentId) return 3;
    return -1;
  };
  const best = candidates
    .map((c) => ({ c, rank: rank(c) }))
    .filter(({ rank }) => rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.c.zoneId.localeCompare(b.c.zoneId))[0];
  return best?.c.zoneId ?? null;
}

/**
 * Whether we have pickup data for a place: a zone of its own, its
 * locality's or its village's. Candidates may be every zone member:
 * pickZone ignores other places' entries.
 */
export function hasZone(
  candidates: ZoneCandidate[],
  place: ZonePlace,
): boolean {
  return pickZone(candidates, place) !== null;
}

export type ListedPlace = { id: string; label: string };

/**
 * The id of a locality's heading or line on /ulice (the town's streets, a
 * village and its streets), from its SIMC: the breadcrumbs link there. Prefixed,
 * as an id should not start with a digit.
 */
export function localityAnchor(simc: string): string {
  return `m-${simc}`;
}

/** /ulice's list: the town's streets by first letter, then the villages. */
export type PlaceList = {
  /** The town's SIMC, null without town streets. */
  townId: string | null;
  town: Array<{ letter: string; places: ListedPlace[] }>;
  /** Every village is a place (id: its SIMC), with its streets if any. */
  villages: Array<{
    id: string;
    label: string;
    streets: ListedPlace[];
  }>;
};

const collator = new Intl.Collator(LANG);

/** "A", "Ł", "Ż"; streets named from a number ("3 Maja") under "0–9". */
function letterOf(name: string): string {
  const letter = name.charAt(0).toLocaleUpperCase(LANG);
  return /\d/.test(letter) ? "0–9" : letter;
}

/**
 * The search index's places for /ulice, in Polish order (Ł after L, Ż at the
 * end): town streets by their own name, not the prefix; villages by name,
 * village streets under their village. Each entry is its place's label
 * (placeLabel) less what its group already names: a street under the town's
 * heading or its village's line is placeLabel(street, null), its group plus
 * it the label search shows; a village part keeps its village.
 */
export function placeList(
  streets: Array<{
    id: string;
    prefix: string;
    name: string;
    localityId: string;
    locality: string;
    localityKind: Locality["kind"];
  }>,
  villages: Array<{
    id: string;
    name: string;
    parent: string | null;
  }>,
): PlaceList {
  const byName = <T extends { name: string; label: string }>(a: T, b: T) =>
    collator.compare(a.name, b.name) || collator.compare(a.label, b.label);
  // Its locality is its group's: the town's heading, or its village's line.
  const listed = (s: (typeof streets)[number]) => ({
    id: s.id,
    name: s.name,
    label: placeLabel(streetName(s.prefix, s.name), null),
  });

  const town: PlaceList["town"] = [];
  for (const street of streets
    .filter((s) => s.localityKind === "miasto")
    .map(listed)
    .sort(byName)) {
    const letter = letterOf(street.name);
    if (town.at(-1)?.letter !== letter) town.push({ letter, places: [] });
    town.at(-1)?.places.push({ id: street.id, label: street.label });
  }

  // Every village is a place, and holds its own streets: one line.
  const villageStreets = Map.groupBy(
    streets.filter((s) => s.localityKind !== "miasto"),
    (s) => s.localityId,
  );
  const groups = villages
    .map((v) => ({
      id: v.id,
      name: v.name,
      label: placeLabel(v.name, v.parent),
      streets: (villageStreets.get(v.id) ?? []).map(listed),
    }))
    .sort(byName);

  return {
    townId:
      streets.find((s) => s.localityKind === "miasto")?.localityId ?? null,
    town,
    villages: groups.map(({ id, label, streets }) => ({
      id,
      label,
      streets: streets.sort(byName).map(({ id, label }) => ({ id, label })),
    })),
  };
}
