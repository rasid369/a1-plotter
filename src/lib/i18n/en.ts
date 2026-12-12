import { EN_COMPONENTS } from "./en/components";
import { EN_EDITOR } from "./en/editor";
import { EN_FONTS } from "./en/fonts";
import { EN_GENERATORS } from "./en/generators";
import { EN_LIB } from "./en/lib";
import { EN_MODIFIERS } from "./en/modifiers";
import { EN_PANELS } from "./en/panels";

/** Indonesian source string to English. Indonesian is the key; see `tr` in ./index. */
export const EN: Record<string, string> = {
  ...EN_LIB,
  ...EN_COMPONENTS,
  ...EN_PANELS,
  ...EN_EDITOR,
  ...EN_MODIFIERS,
  ...EN_GENERATORS,
  ...EN_FONTS,
};
