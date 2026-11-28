import assert from "node:assert/strict";
import { test } from "node:test";
import {
  gminaShortName,
  hasZone,
  localityAnchor,
  pickZone,
  placeLabel,
  placeList,
  placeTitle,
  scheduleName,
  streetName,
  terytName,
} from "./places.ts";

test("one label per place: the most specific part first, then what holds it", () => {
  // A town street, a village street, a village, a village part.
  const street = placeLabel(streetName("ul.", "Rynek"), "Lubaczów");
  const villageStreet = placeLabel(streetName("ul.", "Polna"), "Lisie Jamy");
  const village = placeLabel("Lisie Jamy", null);
  const part = placeLabel("Smolińce", village);
  assert.equal(street, "ul. Rynek, Lubaczów");
  assert.equal(villageStreet, "ul. Polna, Lisie Jamy");
  assert.equal(village, "Lisie Jamy");
  assert.equal(part, "Smolińce, Lisie Jamy");
  // No parentheses and no gmina: the whole site is one.
  for (const label of [street, villageStreet, village, part])
    assert.doesNotMatch(label, /[()]|\bgm\./, label);
});

test("a title adds the gmina outside the town, to the one label", () => {
  const town = { kind: "miasto" as const, gmina: "Lubaczów (miasto)" };
  const village = { kind: "wies" as const, gmina: "Lubaczów (gmina)" };
  const part = { kind: "czesc_wsi" as const, gmina: "Lubaczów (gmina)" };
  const gmina = `gm. ${gminaShortName(village.gmina)}`;
  const street = placeLabel(streetName("ul.", "Rynek"), "Lubaczów");
  const villageStreet = placeLabel(streetName("ul.", "Leśna"), "Basznia Dolna");
  const dabrowa = placeLabel("Dąbrowa", null);
  const smolince = placeLabel("Smolińce", "Lisie Jamy");
  assert.equal(placeTitle(street, town), street);
  assert.equal(
    placeTitle(villageStreet, village),
    placeLabel(villageStreet, gmina),
  );
  assert.equal(placeTitle(dabrowa, village), placeLabel(dabrowa, gmina));
  assert.equal(placeTitle(smolince, part), placeLabel(smolince, gmina));
  // A title names more than the place's name outside the town.
  assert.ok(placeTitle(dabrowa, village).startsWith(`${dabrowa}, `));
});

test("street names do not repeat their prefix", () => {
  assert.equal(streetName("ul.", "Adama Asnyka"), "ul. Adama Asnyka");
  assert.equal(streetName("os.", "Osiedle Mickiewicza"), "Osiedle Mickiewicza");
  assert.equal(
    streetName("al.", "aleja kardynała Mariana Jaworskiego"),
    "aleja kardynała Mariana Jaworskiego",
  );
  assert.equal(
    streetName("rondo", "Rondo im. Zesłańców Sybiru"),
    "Rondo im. Zesłańców Sybiru",
  );
  assert.equal(streetName("os.", "Słoneczne"), "os. Słoneczne");
});

test("pickZone: street entry, then own locality, then the parent village", () => {
  const street = { zoneId: "z-street", localityId: "L", streetId: "L-1" };
  const own = { zoneId: "z-own", localityId: "P1", streetId: null };
  const parent = { zoneId: "z-parent", localityId: "V", streetId: null };
  const part = { localityId: "P1", parentId: "V" };

  assert.equal(pickZone([parent], part), "z-parent");
  assert.equal(pickZone([parent, own], part), "z-own");
  assert.equal(pickZone([], part), null);
  assert.equal(
    pickZone([street, { zoneId: "z-town", localityId: "L", streetId: null }], {
      localityId: "L",
      parentId: null,
      streetId: "L-1",
    }),
    "z-street",
  );
  // Another street's entry never counts.
  assert.equal(
    pickZone([street], { localityId: "L", parentId: null, streetId: "L-2" }),
    null,
  );
});

test("hasZone: own, locality's or village's", () => {
  const members = [
    { zoneId: "z1", localityId: "L", streetId: "L-1" },
    { zoneId: "z2", localityId: "V", streetId: null },
    { zoneId: "z3", localityId: "L", streetId: "L-2" },
  ];
  const street = (streetId: string) => ({
    localityId: "L",
    parentId: null,
    streetId,
  });
  assert.equal(hasZone(members, street("L-1")), true);
  assert.equal(hasZone(members, street("L-2")), true);
  assert.equal(hasZone(members, street("L-3")), false);
  assert.equal(hasZone(members, { localityId: "P", parentId: "V" }), true);
  assert.equal(hasZone(members, { localityId: "W", parentId: null }), false);
});

test("a schedule link names who publishes it", () => {
  assert.equal(
    scheduleName("Lubaczów (miasto)"),
    "harmonogram Urzędu Miejskiego w Lubaczowie",
  );
  assert.equal(
    scheduleName("Lubaczów (gmina)"),
    "harmonogram Urzędu Gminy Lubaczów",
  );
  assert.equal(scheduleName("Oleszyce (gmina)"), "harmonogram gminy Oleszyce");
});

test("/ulice lists the town by letter in Polish order, villages with their streets", () => {
  // Lisie Jamy has streets and is a place too: one line, its streets under it.
  const town = (id: string, name: string, prefix = "ul.") => ({
    id,
    prefix,
    name,
    localityId: "0972447",
    locality: "Lubaczów",
    localityKind: "miasto" as const,
  });
  const list = placeList(
    [
      town("6", "Źródlana"),
      town("1", "Leśna"),
      town("2", "Łąkowa"),
      town("3", "Szkolna"),
      town("4", "Śląska"),
      town("5", "Żeromskiego"),
      town("7", "Zielona", "al."),
      town("8", "3 Maja"),
      {
        id: "9",
        prefix: "ul.",
        name: "Polna",
        localityId: "0606234",
        locality: "Lisie Jamy",
        localityKind: "wies",
      },
    ],
    [
      { id: "10", name: "Szczutków", parent: null },
      { id: "11", name: "Dąbrowa", parent: null },
      { id: "0606234", name: "Lisie Jamy", parent: null },
      { id: "12", name: "Smolińce", parent: "Lisie Jamy" },
    ],
  );
  // Every entry is the place's one label less its group: the town's heading
  // or its village's line names the locality.
  const inTown = (prefix: string, name: string) =>
    placeLabel(streetName(prefix, name), null);
  assert.deepEqual(
    list.town.map(({ letter, places }) => [letter, places.map((p) => p.label)]),
    [
      ["0–9", [inTown("ul.", "3 Maja")]],
      ["L", [inTown("ul.", "Leśna")]],
      ["Ł", [inTown("ul.", "Łąkowa")]],
      ["S", [inTown("ul.", "Szkolna")]],
      ["Ś", [inTown("ul.", "Śląska")]],
      ["Z", [inTown("al.", "Zielona")]],
      ["Ź", [inTown("ul.", "Źródlana")]],
      ["Ż", [inTown("ul.", "Żeromskiego")]],
    ],
  );
  // The group headings' SIMC: the town's, and each village's.
  assert.equal(list.townId, "0972447");
  assert.equal(localityAnchor("0972447"), "m-0972447");
  assert.deepEqual(list.villages, [
    { id: "11", label: placeLabel("Dąbrowa", null), streets: [] },
    {
      id: "0606234",
      label: placeLabel("Lisie Jamy", null),
      streets: [
        {
          id: "9",
          label: placeLabel(streetName("ul.", "Polna"), null),
        },
      ],
    },
    { id: "12", label: placeLabel("Smolińce", "Lisie Jamy"), streets: [] },
    { id: "10", label: placeLabel("Szczutków", null), streets: [] },
  ]);
});

test("a street's name in TERYT's order: NAZWA_2, then NAZWA_1", () => {
  assert.equal(terytName("Asnyka", "Adama"), "Adama Asnyka");
  assert.equal(terytName("Rynek", null), "Rynek");
  assert.equal(
    streetName("os.", terytName("Osiedle Mickiewicza", null)),
    "Osiedle Mickiewicza",
  );
});
