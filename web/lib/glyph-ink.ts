import type { Font, Glyph } from "fontkit";

/**
 * A text laid out by fontkit (default features, as PDFKit lays it out), only
 * its glyphs with ink, each with its pen position in font units. A space has
 * no outline: fontkit 2 gave its box as ±Infinity, which Math.min and max
 * passed over, fontkit 3 as zeros at its pen position, which would stretch a
 * text's ink to a leading or trailing space. So it is left out here, by its
 * empty outline, whatever box the version gives it.
 */
export function inkedGlyphs(
  font: Font,
  text: string,
): { glyph: Glyph; at: number }[] {
  const run = font.layout(text);
  let x = 0;
  return run.glyphs.flatMap((glyph, i) => {
    const at = x;
    x += run.positions[i].xAdvance;
    return glyph.path.commands.length > 0 ? [{ glyph, at }] : [];
  });
}
