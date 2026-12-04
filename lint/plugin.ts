import { commentStyle, noLowValueComments } from "./comment-style.ts";
import { exportStyle } from "./export-style.ts";
import { namespaceImports, sameFolderImports } from "./import-style.ts";
import { jsdocPlacement } from "./jsdoc-placement.ts";
import { noInlineProps } from "./no-inline-props.ts";
import { topDownOrder } from "./top-down-order.ts";

export default {
  meta: { name: "wadsmith" },
  rules: {
    "comment-style": commentStyle,
    "export-style": exportStyle,
    "jsdoc-placement": jsdocPlacement,
    "namespace-imports": namespaceImports,
    "no-inline-props": noInlineProps,
    "no-low-value-comments": noLowValueComments,
    "same-folder-imports": sameFolderImports,
    "top-down-order": topDownOrder,
  },
};
