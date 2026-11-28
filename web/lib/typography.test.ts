import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { jsx, jsxs } from "./jsx/jsx-runtime.ts";
import { withTiedText } from "./jsx/text-children.ts";
import { tieAcross, tieOneLetterWords } from "./typography.ts";

// A one-letter word keeps to the next (t450): the space after it
// non-breaking, wherever it is, and nothing else changed.

const NB = "\u00a0";

test("each one-letter word, in any case, ties to the next", () => {
  for (const letter of ["a", "i", "o", "u", "w", "z"])
    for (const word of [letter, letter.toUpperCase()])
      assert.equal(
        tieOneLetterWords(`dom ${word} ogród`),
        `dom ${word}${NB}ogród`,
      );
});

test("at the text's start, after punctuation and quotes", () => {
  assert.equal(tieOneLetterWords("W razie"), `W${NB}razie`);
  assert.equal(tieOneLetterWords("(z nim)"), `(z${NB}nim)`);
  assert.equal(tieOneLetterWords("„a potem”"), `„a${NB}potem”`);
  assert.equal(tieOneLetterWords("tak, i tak"), `tak, i${NB}tak`);
});

test("consecutive one-letter words tie as one run", () => {
  assert.equal(tieOneLetterWords("a w domu"), `a${NB}w${NB}domu`);
  assert.equal(tieOneLetterWords("i w Lubaczowie"), `i${NB}w${NB}Lubaczowie`);
});

test("already non-breaking text stays as it is", () => {
  const tied = `i${NB}w${NB}domu`;
  assert.equal(tieOneLetterWords(tied), tied);
  assert.equal(
    tieOneLetterWords(tieOneLetterWords("z nim i z nią")),
    `z${NB}nim i${NB}z${NB}nią`,
  );
});

test("white space runs collapse into one non-breaking space", () => {
  assert.equal(tieOneLetterWords("w \n  domu"), `w${NB}domu`);
});

test("longer words, letters inside tokens and other letters stay", () => {
  for (const text of [
    "dom we wsi",
    "Lubaczów, ul. Mickiewicza",
    "e-mail a@b.pl",
    "conaulicy.pl/a b",
    "3a b",
    "x y q",
    "ó ą ę",
  ])
    assert.equal(tieOneLetterWords(text), text);
});

test("a trailing one-letter word ties only when something follows", () => {
  assert.equal(tieOneLetterWords("mieszkam w "), "mieszkam w ");
  assert.equal(tieOneLetterWords("mieszkam w ", true), `mieszkam w${NB}`);
});

test("across two texts: the second's leading space, after a one-letter word", () => {
  assert.equal(tieAcross("także z", " "), NB);
  assert.equal(tieAcross("także z", "  dalej"), `${NB}dalej`);
  assert.equal(tieAcross("także", " dalej"), " dalej");
  assert.equal(tieAcross("z", "dalej"), "dalej");
});

test("the runtime ties text children only, never props or a script", () => {
  const props = { href: "/a w b", title: "a w b", children: "a w b" };
  assert.deepEqual(withTiedText("a", props), {
    ...props,
    children: `a${NB}w${NB}b`,
  });
  const json = { children: '{"a":"i w"}' };
  assert.equal(withTiedText("script", json), json);
  assert.equal(withTiedText("style", json), json);
  const untouched = { children: "dom" };
  assert.equal(withTiedText("p", untouched), untouched);
});

test("rendered through the runtime: before an element or a {' '}", () => {
  const html = renderToStaticMarkup(
    jsxs("p", {
      children: [
        "także z",
        " ",
        jsx("a", { href: "/a w", children: "Lubaczowa i gminy" }),
        " i ",
        jsx("b", { children: "dom w" }),
        " domu w ",
        null,
      ],
    }),
  );
  assert.equal(
    html,
    `<p>także z${NB}<a href="/a w">Lubaczowa i${NB}gminy</a> i${NB}<b>dom w</b> domu w </p>`,
  );
});
