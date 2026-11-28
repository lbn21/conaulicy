// Polish typography (t450): a one-letter word („i”, „a”, „o”, „u”, „w”,
// „z”, any case) never ends a line. The space after it becomes a
// non-breaking one (U+00A0), so the browser (and PDFKit's line breaker)
// moves the word with the next. Applied to every text child the site
// renders (lib/jsx/jsx-runtime.ts) and to the PDF's wrapped text; never to
// attributes, URLs, metadata, JSON-LD or what search matches.

const NBSP = "\u00a0";

// A one-letter word: not after a letter, digit, mark or a character that
// joins a token („e-mail”, „conaulicy.pl”, a path), then plain white space.
const ONE_LETTER = /(?<![\p{L}\p{N}\p{M}_.\-/@])([aiouwz])[ \t\r\n]+/giu;

/**
 * Text with a non-breaking space after each one-letter word that something
 * follows: within the text, or, when `continues` (more text or an element
 * comes after it in the same block), at its end as well.
 */
export function tieOneLetterWords(text: string, continues = false): string {
  return text.replace(ONE_LETTER, (match, word: string, at: number) =>
    continues || at + match.length < text.length ? word + NBSP : match,
  );
}

const ENDS_ONE_LETTER = /(?<![\p{L}\p{N}\p{M}_.\-/@])[aiouwz]$/iu;
const LEADING_SPACE = /^[ \t\r\n]+/;

/**
 * Two texts that are one where they meet (React's adjacent text children,
 * „z{" "}<a>”): when `before` ends with a one-letter word and `after`
 * starts with white space, `after` with a non-breaking space there instead.
 */
export function tieAcross(before: string, after: string): string {
  return ENDS_ONE_LETTER.test(before)
    ? after.replace(LEADING_SPACE, NBSP)
    : after;
}
