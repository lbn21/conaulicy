import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

// The address search needs JavaScript; the address pages, with their dates,
// are whole HTML and work without it (scripts/routes/examples.mjs reads an
// address page's served HTML, no JavaScript, and fails without a pickup in
// it). No page may say anything works without JavaScript, nor that the
// search does, and /dostepnosc says the search needs it.

const APP = join(import.meta.dirname, "..", "app");

/** Every page's source under app/. */
function pages(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pages(path);
    return entry.name === "page.tsx" ? [path] : [];
  });
}

/** JSX text on one line, as a reader sees it. */
const text = (path: string) => readFileSync(path, "utf8").replace(/\s+/g, " ");

/** A page's sentences that are about the search. */
const searchSentences = (path: string) =>
  text(path)
    .split(/[.!?](?:\s|$)/)
    .filter((s) => /wyszukiw/i.test(s));

const WITHOUT_JS = /bez (JavaScript|JS|niego|skrypt)/i;

test("no page says anything works without JavaScript by name", () => {
  const claims = pages(APP).filter((path) =>
    /bez (JavaScript|JS)/i.test(text(path)),
  );
  assert.deepEqual(claims, []);
});

test("no page says the search works without JavaScript", () => {
  const claims = pages(APP).flatMap((path) =>
    searchSentences(path)
      .filter((s) => WITHOUT_JS.test(s))
      .map((s) => `${path}: ${s.trim()}`),
  );
  assert.deepEqual(claims, []);
});

test("/dostepnosc says the search needs JavaScript", () => {
  const needs = searchSentences(join(APP, "dostepnosc", "page.tsx")).filter(
    (s) => /potrzebuje JavaScript/i.test(s),
  );
  assert.equal(needs.length, 1);
});
