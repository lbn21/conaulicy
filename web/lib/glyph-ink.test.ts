import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { create, type Font } from "fontkit";
import { inkedGlyphs } from "./glyph-ink.ts";

const FONTS = path.join(import.meta.dirname, "../assets/fonts");
const font = create(
  readFileSync(path.join(FONTS, "AtkinsonHyperlegibleNext-Regular.ttf")),
) as Font;

// A space has no ink, whatever box fontkit gives it (±Infinity in 2, zeros
// at its pen position in 3): a text with spaces around it has the ink of the
// text alone, and a space alone none.
test("glyph ink: spaces (plain, no-break, thin) have none", () => {
  const word = "Tak";
  const ids = (text: string) => inkedGlyphs(font, text).map((g) => g.glyph.id);
  for (const space of [" ", "\u00a0", "\u2009"]) {
    assert.deepEqual(ids(`${space}${word}${space}`), ids(word));
    assert.deepEqual(ids(space), []);
  }
  const text = "Zażółć gęślą jaźń";
  assert.equal(
    ids(text).length,
    font.layout(text.replaceAll(" ", "")).glyphs.length,
  );
});
