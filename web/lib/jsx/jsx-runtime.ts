// React's automatic JSX runtime, with text children tied
// (lib/jsx/text-children.ts).
import { jsx as reactJsx, jsxs as reactJsxs } from "react/jsx-runtime";
import { withTiedText } from "./text-children.ts";

export { Fragment, type JSX } from "react/jsx-runtime";

export const jsx: typeof reactJsx = (type, props, key) =>
  reactJsx(type, withTiedText(type, props), key);

export const jsxs: typeof reactJsxs = (type, props, key) =>
  reactJsxs(type, withTiedText(type, props), key);
