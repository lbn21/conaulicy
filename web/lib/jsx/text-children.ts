// The site's JSX runtime's one change to React's (tsconfig.json
// jsxImportSource): an element's text children pass through
// tieOneLetterWords (lib/typography.ts) before React renders them, so every
// line of copy and data the site shows, on the server and in the browser
// alike, keeps a one-letter word with the next. Only `children`: no
// attribute, URL or other prop; nor a <script> or <style> (JSON-LD).

import { tieAcross, tieOneLetterWords } from "../typography.ts";

const RAW = new Set(["script", "style"]);

/** Whether a child renders something (text or an element). */
const shown = (child: unknown) =>
  child !== null && child !== undefined && typeof child !== "boolean";

export function withTiedText<P>(type: unknown, props: P): P {
  if (typeof type === "string" && RAW.has(type)) return props;
  const children = (props as { children?: unknown } | null)?.children;
  if (typeof children === "string") {
    const tied = tieOneLetterWords(children);
    return tied === children ? props : { ...props, children: tied };
  }
  if (!Array.isArray(children)) return props;
  let changed = false;
  const tied = children.map((child, i) => {
    if (typeof child !== "string") return child;
    const before = children[i - 1];
    const joined =
      typeof before === "string" ? tieAcross(before, child) : child;
    const next = tieOneLetterWords(joined, children.slice(i + 1).some(shown));
    if (next !== child) changed = true;
    return next;
  });
  return changed ? { ...props, children: tied } : props;
}
