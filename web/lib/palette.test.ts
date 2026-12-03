import assert from "node:assert/strict";
import { test } from "node:test";
import { GOVUK_FUNCTIONAL } from "./govuk-colours.ts";
import { group, PRIMARY, WARNING_LEVELS, WARNING_TEXT } from "./palette.ts";

// WCAG 2.x relative luminance of a #rrggbb colour.
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test("GOV.UK's method on #1d70b8 gives GOV.UK's blue group", () => {
  // govuk-frontend 6.5.1, settings/_colours-palette--internal.scss.
  assert.deepEqual(group("#1d70b8"), {
    primary: "#1d70b8",
    "tint-25": "#5694ca",
    "tint-50": "#8eb8dc",
    "tint-80": "#d2e2f1",
    "tint-95": "#f4f8fb",
    "shade-10": "#1a65a6",
    "shade-25": "#16548a",
    "shade-50": "#0f385c",
  });
});

test("our primary in the same steps: each tint lighter, each shade darker", () => {
  // The steps keep GOV.UK's order on our colour.
  const ours = group(PRIMARY);
  assert.equal(ours.primary, PRIMARY);
  const order = [
    "tint-95",
    "tint-80",
    "tint-50",
    "tint-25",
    "primary",
    "shade-10",
    "shade-25",
    "shade-50",
  ] as const;
  for (let i = 1; i < order.length; i++)
    assert.ok(
      luminance(ours[order[i - 1]]) > luminance(ours[order[i]]),
      `${order[i - 1]} > ${order[i]}`,
    );
});

test("every IMGW warning level's text on its colour: WCAG AA, 4.5:1 or more", () => {
  // WCAG 2.x contrast ratio, from the tokens: the pair the address
  // page's band and the home page's level tag both draw.
  const ratio = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const levels = Object.keys(WARNING_LEVELS) as (keyof typeof WARNING_LEVELS)[];
  assert.deepEqual(Object.keys(WARNING_TEXT).sort(), [...levels].sort());
  assert.ok(levels.length >= 3);
  for (const level of levels) {
    const text = GOVUK_FUNCTIONAL[WARNING_TEXT[level]];
    const fill = WARNING_LEVELS[level];
    assert.match(text, /^#[0-9a-f]{6}$/i);
    const r = ratio(text, fill);
    assert.ok(r >= 4.5, `${level}: ${text} on ${fill} is ${r.toFixed(2)}:1`);
  }
});
