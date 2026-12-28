import { createRequire } from "node:module";

import { noClassNameConcatenation } from "./no-classname-concatenation.js";

const { name, version } = createRequire(import.meta.url)("../package.json");

/** @type {import("eslint").ESLint.Plugin} */
export default {
  // ESLint keys its lint cache on this version, so a Devkit upgrade invalidates cached results.
  meta: { name, version },
  rules: { "no-classname-concatenation": noClassNameConcatenation },
};
