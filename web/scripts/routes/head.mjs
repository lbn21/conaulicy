// The address pages' heads (components/page-head.tsx, docs/layout.md Page
// head), one spacing scale (t373): on the first place of each type in the
// CI fixture's search index (a street, a village, a village part), at 390
// and 1280 px: the breadcrumbs the band's first line and the band straight
// under the header, no gap (t400); the band's gaps (top padding to the
// breadcrumbs, the breadcrumbs to the h1, the h1 to its next line, the
// last line to the bottom) the same on the address page, /smieci, /woda
// and /prad, within 0.5 px, the breadcrumbs centred between the header
// and the h1, the h1 straight after them (no caption, t449). Only the
// h1's height may differ (a title that wraps).

import { searchIndexOf } from "../lib/server.mjs";

const WIDTHS = [390, 1280];
const TOLERANCE = 0.5;
const PAGES = ["", "/smieci", "/woda", "/prad"];

/**
 * The band's gaps, in px, in order; null unless the breadcrumbs come first
 * and the h1 straight after them.
 */
const gaps = (page) =>
  page.evaluate(() => {
    const header = document.querySelector(".govuk-template__header");
    const band = document.querySelector("main .app-band");
    const [crumbs, ...rest] = band.children;
    if (!crumbs.matches("nav.govuk-breadcrumbs")) return null;
    const b = band.getBoundingClientRect();
    const c = crumbs.getBoundingClientRect();
    const kids = rest.map((el) => el.getBoundingClientRect());
    const h1 = rest.findIndex((el) => el.tagName === "H1");
    if (h1 !== 0) return null;
    return {
      header: b.top - header.getBoundingClientRect().bottom,
      top: c.top - b.top,
      crumbs: kids[0].top - c.bottom,
      afterH1: kids[h1 + 1].top - kids[h1].bottom,
      bottom: b.bottom - kids.at(-1).bottom,
    };
  });

export async function check({ origin }, failures) {
  const home = await (await fetch(`${origin}/`)).text();
  const { places } = await searchIndexOf(origin, home);
  const firsts = new Map();
  for (const [id, , type] of places)
    if (!firsts.has(type)) firsts.set(type, id);
  if (firsts.size === 0) failures.push("/: no search index");
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  const seen = [];
  try {
    for (const width of WIDTHS) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        reducedMotion: "reduce",
      });
      const page = await context.newPage();
      for (const id of firsts.values()) {
        const all = {};
        for (const sub of PAGES) {
          await page.goto(`${origin}/adres/${id}${sub}`, {
            waitUntil: "networkidle",
          });
          const g = await gaps(page);
          if (g) all[sub || "/"] = g;
          else
            failures.push(
              `/adres/${id}${sub} at ${width}: the breadcrumbs not the band's first line, or the h1 not its second`,
            );
        }
        const at = `/adres/${id} at ${width}`;
        if (!all["/smieci"]) continue;
        const ref = all["/smieci"];
        for (const [sub, g] of Object.entries(all))
          for (const [key, value] of Object.entries(g))
            if (Math.abs(value - ref[key]) > TOLERANCE)
              failures.push(
                `${at}: ${sub}'s ${key} gap ${value.toFixed(2)} px, /smieci's ${ref[key].toFixed(2)}`,
              );
        for (const [sub, g] of Object.entries(all)) {
          if (Math.abs(g.header) > TOLERANCE)
            failures.push(
              `${at}: ${sub}'s band ${g.header.toFixed(2)} px below the header, want 0`,
            );
          if (Math.abs(g.crumbs - g.top) > TOLERANCE)
            failures.push(
              `${at}: ${sub}'s breadcrumbs ${g.top.toFixed(2)} px below the band's top, ${g.crumbs.toFixed(2)} above the next line`,
            );
        }
        seen.push(
          `${id}@${width} ${["header", "top", "crumbs", "afterH1", "bottom"].map((k) => `${k} ${ref[k].toFixed(1)}`).join(" ")}`,
        );
      }
      await context.close();
    }
  } finally {
    await browser.close();
  }
  return `Heads: one scale on every address page; ${seen.join("; ")}.`;
}
