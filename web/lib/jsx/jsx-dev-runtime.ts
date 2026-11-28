// React's development JSX runtime, with text children tied
// (lib/jsx/text-children.ts), as jsx-runtime.ts.
import { jsxDEV as reactJsxDEV } from "react/jsx-dev-runtime";
import { withTiedText } from "./text-children.ts";

export { Fragment, type JSX } from "react/jsx-dev-runtime";

export const jsxDEV: typeof reactJsxDEV = (
  type,
  props,
  key,
  isStatic,
  source,
  self,
) => reactJsxDEV(type, withTiedText(type, props), key, isStatic, source, self);
