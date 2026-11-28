// No one-letter word at a line's end (t450, lib/typography.ts): at 360 px,
// on the home page, an address page, its /smieci, /woda and /prad, the
// gmina's /woda, /ulice and the static pages (the footer on each), no
// visible one-letter word („i”, „w”, „z”, ...) whose next word, in the same
// block, starts another line.

import { ROUTES } from "../lib/server.mjs";

const WIDTH = 360;
const NAMES = [
  "home",
  "city-street",
  "city-street-waste",
  "city-street-water",
  "city-street-power",
  "gmina-water",
  "all-places",
  "about",
  "privacy",
  "accessibility",
];

/**
 * In the page: each visible one-letter word whose next word, in its block,
 * is on a lower line; its text with the next word, as `„w” | „Lubaczowie”`.
 */
const lineEndOrphans = (page) =>
  page.evaluate(() => {
    const ONE = /(?<![\p{L}\p{N}])[aiouwz](?=[\s ]+\S)/giu;
    const blockOf = (node) => {
      let el = node.parentElement;
      while (el && getComputedStyle(el).display.startsWith("inline"))
        el = el.parentElement;
      return el;
    };
    const visible = (node) => {
      const el = node.parentElement;
      return el?.checkVisibility({ visibilityProperty: true }) ?? false;
    };
    const rect = (node, at) => {
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + 1);
      return range.getClientRects()[0];
    };
    // The text nodes, in document order, outside <script>/<style>.
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );
    const texts = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode())
      if (!n.parentElement.closest("script, style, noscript")) texts.push(n);
    // The next non-space character after (node, at), in the same block.
    const nextChar = (index, at) => {
      const block = blockOf(texts[index]);
      for (let i = index; i < texts.length; i++) {
        if (i > index && blockOf(texts[i]) !== block) return null;
        const s = texts[i].textContent;
        for (let j = i === index ? at : 0; j < s.length; j++)
          if (!/[\s ]/.test(s[j])) return [texts[i], j];
      }
      return null;
    };
    const found = [];
    texts.forEach((node, index) => {
      if (!visible(node)) return;
      for (const m of node.textContent.matchAll(ONE)) {
        const word = rect(node, m.index);
        const next = nextChar(index, m.index + 1);
        if (!word || !next) continue;
        const after = rect(...next);
        if (after && after.top >= word.bottom - 1) {
          const tail = next[0].textContent.slice(next[1]).split(/\s/)[0];
          found.push(`„${m[0]}” | „${tail}”`);
        }
      }
    });
    return found;
  });

export async function check({ origin }, failures) {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  const seen = [];
  try {
    const context = await browser.newContext({
      viewport: { width: WIDTH, height: 900 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    for (const name of NAMES) {
      const { path } = ROUTES.find((r) => r.name === name);
      await page.goto(`${origin}${path}`, { waitUntil: "networkidle" });
      await page.evaluate(() => document.fonts.ready);
      const orphans = await lineEndOrphans(page);
      for (const o of orphans)
        failures.push(`${path} at ${WIDTH} px: a line ends ${o}`);
      seen.push(path);
    }
  } finally {
    await browser.close();
  }
  return `orphans: no line ends in a one-letter word at ${WIDTH} px (${seen.join(", ")})`;
}
