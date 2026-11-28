import assert from "node:assert/strict";
import { test } from "node:test";
import { placeLabel, streetName } from "./places.ts";
import { matcher, type SearchIndex } from "./search.ts";
import { HINT, HINT_EXAMPLES } from "./search-hint.ts";
import { ZUK_PLACES } from "./zuk-places.generated.ts";

// Every street and locality TERYT has in both gminy, labelled as the site's
// index labels them.
const names = new Map(ZUK_PLACES.localities.map((l) => [l.id, l.name]));
const INDEX: SearchIndex = [
  ...ZUK_PLACES.streets.map((s): SearchIndex[number] => [
    s.id,
    placeLabel(streetName(s.cecha, s.name), names.get(s.localityId) ?? ""),
    s.cecha,
  ]),
  ...ZUK_PLACES.localities.map((l): SearchIndex[number] => [
    l.id,
    placeLabel(l.name, l.parentId ? (names.get(l.parentId) ?? null) : null),
    l.kind,
  ]),
];
const match = matcher(INDEX);

test("the hint quotes every example", () => {
  assert.equal(
    HINT,
    "Na przykład Asnyka albo Lisie Jamy – polskie znaki nie są potrzebne",
  );
  for (const { text } of HINT_EXAMPLES) assert.ok(HINT.includes(text), text);
});

for (const { text, id } of HINT_EXAMPLES) {
  test(`"${text}": one place`, () => {
    const [hit] = match(text).hits;
    assert.equal(hit?.id, id);

    const street = ZUK_PLACES.streets.find((s) => s.id === id);
    const locality = ZUK_PLACES.localities.find((l) => l.id === id);
    assert.ok(street || locality, `${id} not in ZUK_PLACES`);
    // The only place of that name in both gminy.
    const same = street
      ? ZUK_PLACES.streets.filter((s) => s.name1 === street.name1)
      : ZUK_PLACES.localities.filter((l) => l.name === locality?.name);
    assert.equal(same.length, 1);
  });
}
