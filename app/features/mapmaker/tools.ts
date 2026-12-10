/** The editor's tools, in the order of the tool rail. */
export type Tool =
  "select" | "brush" | "land" | "stamp" | "line" | "shape" | "text";

export const TOOLS: { key: Tool; labelKey: string }[] = [
  { key: "select", labelKey: "mmToolSelect" },
  { key: "brush", labelKey: "mmToolBrush" },
  { key: "land", labelKey: "mmToolLand" },
  { key: "stamp", labelKey: "mmToolStamp" },
  { key: "line", labelKey: "mmToolLine" },
  { key: "shape", labelKey: "mmToolShape" },
  { key: "text", labelKey: "mmToolText" },
];

/** Tools that open an options panel beside the rail. */
export const PANEL_TOOLS: readonly Tool[] = [
  "brush",
  "land",
  "stamp",
  "line",
  "shape",
  "text",
];
