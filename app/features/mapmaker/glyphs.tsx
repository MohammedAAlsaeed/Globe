import type React from "react";
/** Small glyph set for the standalone map creator's dark UI: tool rail, panel tabs and status bar. Kept separate from components/ui/ornaments.tsx, whose set targets the print studio's own icon language. */
const PATHS: Record<string, React.ReactNode> = {
  select: <path d="M5 3l3.5 17 2.2-6.8L17.5 12 5 3Z" />,
  // Lucide "brush" (MIT) — an artist's brush for the paint tool.
  brush: (
    <>
      <path d="m11 10 3 3" />
      <path d="M6.5 21A3.5 3.5 0 1 0 3 17.5a2.62 2.62 0 0 1-.708 1.792A1 1 0 0 0 3 21z" />
      <path d="M9.969 17.031 21.378 5.624a1 1 0 0 0-3.002-3.002L6.967 14.031" />
    </>
  ),
  // Lucide "tree-pine" (MIT) — a tree for the stamp tool.
  stamp: (
    <>
      <path d="m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7H17Z" />
      <path d="M12 22v-3" />
    </>
  ),
  tree: (
    <path d="M8 21v-4M8 5l-3.6 5h1.8L3 14.5 2 17h12l-4.2-7h1.8ZM17 21v-3M14 7l2.5-4L21 9.5h-1.7L22.5 18H16.5" />
  ),
  mountains: <path d="m2.5 19 6.5-12 4 7 2.5-4 6 9ZM7 10.7l2 1.6 2-1.4" />,
  town: (
    <path d="M3 20V11l4-3.5L11 11v9M11 20V6l3-3 3 3v14M17 11h4v9H3M14 9v2M7 14v2" />
  ),
  scatter: (
    <>
      <path d="M3 18c4-5 8-8 18-10" strokeDasharray="1 3" />
      <path d="M6 9l2-4 2 4Z" />
      <path d="M12 15l2-4 2 4Z" />
      <path d="M16 7l2-4 2 4Z" />
    </>
  ),
  auto: (
    <>
      <path d="M8 13l2-5 2 5Z" />
      <path d="M4 20c3-3 7-4 16-4" strokeDasharray="1 3" />
      <path d="M17 3l.8 2.2L20 6l-2.2.8L17 9l-.8-2.2L14 6l2.2-.8Z" />
    </>
  ),
  shuffle: (
    <>
      <path d="M3 7h3c5 0 7 10 12 10h3M18 14l3 3-3 3" />
      <path d="M3 17h3c2 0 3.3-1.6 4.5-3.5M13.5 9.5C14.7 8.2 16 7 18 7h3M18 4l3 3-3 3" />
    </>
  ),
  flipH: (
    <>
      <path d="M12 3v18" strokeDasharray="2 2" />
      <path d="M9 7 4 12l5 5Z" />
      <path d="M15 7l5 5-5 5Z" />
    </>
  ),
  flipV: (
    <>
      <path d="M3 12h18" strokeDasharray="2 2" />
      <path d="M7 9l5-5 5 5Z" />
      <path d="M7 15l5 5 5-5Z" />
    </>
  ),
  group: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="2" strokeDasharray="3 2" />
      <rect x="7" y="7" width="6" height="6" rx="1" />
      <rect x="11" y="11" width="6" height="6" rx="1" />
    </>
  ),
  ungroup: (
    <>
      <rect x="3" y="3" width="8" height="8" rx="1" />
      <rect x="13" y="13" width="8" height="8" rx="1" />
      <path d="M14 5h5v5M5 14v5h5" strokeDasharray="2 2" />
    </>
  ),
  alignLeft: <path d="M4 3v18M8 7h10v4H8zM8 14h6v4H8z" />,
  alignCenterX: <path d="M12 3v18M6 7h12v4H6zM8 14h8v4H8z" />,
  alignRight: <path d="M20 3v18M6 7h10v4H6zM10 14h6v4h-6z" />,
  alignTop: <path d="M3 4h18M7 8h4v10H7zM14 8h4v6h-4z" />,
  alignCenterY: <path d="M3 12h18M7 6h4v12H7zM14 8h4v8h-4z" />,
  alignBottom: <path d="M3 20h18M7 6h4v10H7zM14 10h4v6h-4z" />,
  distributeX: <path d="M4 4v16M20 4v16M10 8h4v8h-4z" />,
  distributeY: <path d="M4 4h16M4 20h16M8 10h8v4H8z" />,
  copy: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" />
    </>
  ),
  reset: (
    <>
      <path d="M4 12a8 8 0 1 0 2.4-5.7" />
      <path d="M4 4v4h4" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7" />,
  path: <path d="M3 17c3-7 6 7 9 0s6-7 9 0" />,
  line: (
    <>
      <path d="M4 18c3-9 7 2 10-6s4-6 6-6" />
      <rect x="2.5" y="16.5" width="3" height="3" rx="0.5" />
      <rect x="18.5" y="4.5" width="3" height="3" rx="0.5" />
    </>
  ),
  pen: (
    <>
      <path d="M12 3l6 9-6 9-6-9Z" />
      <circle cx="12" cy="12" r="1.6" />
      <path d="M12 3v7.4" />
    </>
  ),
  editNodes: (
    <>
      <path d="M5 18C8 6 16 18 19 6" />
      <rect x="3" y="16" width="4" height="4" />
      <rect x="17" y="4" width="4" height="4" />
      <circle cx="12" cy="12" r="2" />
      <path d="M8 9.5l8 5" strokeDasharray="1.5 2" />
    </>
  ),
  reverse: (
    <>
      <path d="M4 8h13l-3-3M20 16H7l3 3" />
    </>
  ),
  closePath: (
    <>
      <path d="M6 18C3 13 6 5 12 5s9 6 6 12" />
      <path d="M6 18c3 2 9 2 12-1" strokeDasharray="2 2" />
    </>
  ),
  region: <path d="M12 3.5 20 8l-2.5 12h-11L4 8Z" />,
  shape: (
    <>
      <rect x="3.5" y="9" width="11" height="11" rx="1" />
      <circle cx="15" cy="9" r="5.5" />
    </>
  ),
  opNew: (
    <>
      <rect x="4" y="4" width="11" height="11" rx="1" />
      <path d="M19 14v6M16 17h6" />
    </>
  ),
  opAdd: (
    <path d="M4 4h10v5h6v11H9v-6H4Z" fill="currentColor" fillOpacity="0.35" />
  ),
  opSubtract: (
    <>
      <path d="M4 4h10v5H9v5H4Z" fill="currentColor" fillOpacity="0.35" />
      <rect x="9" y="9" width="11" height="11" strokeDasharray="2 2" />
    </>
  ),
  opIntersect: (
    <>
      <rect x="4" y="4" width="10" height="10" strokeDasharray="2 2" />
      <rect x="9" y="9" width="11" height="11" strokeDasharray="2 2" />
      <rect
        x="9"
        y="9"
        width="5"
        height="5"
        fill="currentColor"
        fillOpacity="0.5"
      />
    </>
  ),
  opExclude: (
    <>
      <path d="M4 4h10v5H9v5H4Z" fill="currentColor" fillOpacity="0.35" />
      <path d="M14 9h6v11H9v-6h5Z" fill="currentColor" fillOpacity="0.35" />
      <rect x="9" y="9" width="5" height="5" />
    </>
  ),
  door: (
    <>
      <path d="M3 20V5h6M15 5h6v15" />
      <path d="M9 5c0 4 2.5 6 6 6" strokeDasharray="2 2" />
    </>
  ),
  flatten: (
    <>
      <path d="M4 4h10v5h6v11H9v-6H4Z" />
      <path d="M9 14v-5h5" strokeDasharray="2 2" />
    </>
  ),
  release: (
    <>
      <rect x="3" y="3" width="9" height="9" rx="1" />
      <rect x="12" y="12" width="9" height="9" rx="1" />
      <path d="M14 7h4v4M10 17H6v-4" />
    </>
  ),
  mask: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="1.5" />
      <circle cx="12" cy="12" r="4.5" fill="currentColor" fillOpacity="0.35" />
    </>
  ),
  label: <path d="M4 5h16M12 5v14" />,
  text: (
    <>
      <path d="M5 6V4.5h14V6" />
      <path d="M12 4.5V19.5" />
      <path d="M9 19.5h6" />
    </>
  ),
  eyedropper: (
    <>
      <path d="M14.5 4.5l5 5" />
      <path d="M17 2.5a2.1 2.1 0 0 1 3 3l-2.5 2.5-3-3Z" />
      <path d="M15.5 7.5 6 17l-1 3 3-1 9.5-9.5" />
    </>
  ),
  alignStart: (
    <>
      <path d="M20 5H4M20 10h-9M20 15H4M20 20h-9" />
      <path d="M21 3v4" />
    </>
  ),
  alignEnd: (
    <>
      <path d="M4 5h16M4 10h9M4 15h16M4 20h9" />
      <path d="M3 3v4" />
    </>
  ),
  curve_straight: <path d="M3 14h18M6 10v4M10 10v4M14 10v4M18 10v4" />,
  curve_up: <path d="M3 17c4-8 14-8 18 0" />,
  curve_down: <path d="M3 8c4 8 14 8 18 0" />,
  curve_path: <path d="M3 16c3-6 6-6 9-1s6 4 9-3" />,
  eye: (
    <>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  eyeOff: (
    <>
      <path d="M3 3l18 18" />
      <path d="M10.6 5.2A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a15.6 15.6 0 0 1-4 4.8M6.6 6.6C4 8.3 2 12 2 12s3.5 7 10 7c1.4 0 2.6-.3 3.7-.8" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="1.6" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </>
  ),
  unlock: (
    <>
      <rect x="5" y="11" width="14" height="9" rx="1.6" />
      <path d="M8 11V7a4 4 0 0 1 7.4-2" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m20 20-4.3-4.3" />
    </>
  ),
  duplicate: (
    <>
      <rect x="8" y="8" width="12" height="12" rx="1.6" />
      <path d="M4 16V5.6C4 4.7 4.7 4 5.6 4H16" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9 7V4.8c0-.4.4-.8.9-.8h4.2c.5 0 .9.4.9.8V7M6 7l1 13c0 .6.5 1 1 1h8c.5 0 1-.4 1-1l1-13" />
    </>
  ),
  layers: (
    <>
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 13 9 5 9-5" />
    </>
  ),
  objects: (
    <>
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.2" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.2" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.2" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.2" />
    </>
  ),
  zoomIn: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M10.5 8v5M8 10.5h5" />
      <path d="m20 20-4.3-4.3" />
    </>
  ),
  zoomOut: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M8 10.5h5" />
      <path d="m20 20-4.3-4.3" />
    </>
  ),
  hand: (
    <>
      <path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V12" />
      <path d="M11 11V5a1.5 1.5 0 0 1 3 0v6" />
      <path d="M14 11V6.5a1.5 1.5 0 0 1 3 0V13" />
      <path d="M17 10.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.5a6 6 0 0 1-4.6-2.2L5 15.4a1.6 1.6 0 0 1 2.4-2.1L8 14" />
    </>
  ),
  mouse: (
    <>
      <rect x="7" y="3" width="10" height="18" rx="5" />
      <path d="M12 7v3" />
    </>
  ),
  trackpad: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 15h18M12 15v4" />
    </>
  ),
  touch: (
    <>
      <path d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11" />
      <path d="M12 10.5a1.5 1.5 0 0 1 3 0V12" />
      <path d="M15 11a1.5 1.5 0 0 1 3 0v3.5a6.5 6.5 0 0 1-6.5 6.5h-.8a6 6 0 0 1-4.9-2.6L4.6 16a1.6 1.6 0 0 1 2.6-1.8L9 16" />
    </>
  ),
  fit: (
    <>
      <path d="M9 4H5a1 1 0 0 0-1 1v4M15 4h4a1 1 0 0 1 1 1v4M9 20H5a1 1 0 0 1-1-1v-4M15 20h4a1 1 0 0 0 1-1v-4" />
    </>
  ),
  grid: (
    <>
      <path d="M4 4v16M9 4v16M14 4v16M19 4v16M2 9h20M2 14h20" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="1.8" />
      <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h12" />
    </>
  ),
  chevronLeft: <path d="m14 5-7 7 7 7" />,
  plus: <path d="M12 5v14M5 12h14" />,
  up: <path d="m6 15 6-6 6 6" />,
  down: <path d="m6 9 6 6 6-6" />,
  toTop: (
    <>
      <path d="m6 16 6-6 6 6" />
      <path d="M5 5h14" />
    </>
  ),
  toBottom: (
    <>
      <path d="m6 8 6 6 6-6" />
      <path d="M5 19h14" />
    </>
  ),
  print: (
    <>
      <path d="M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-2" />
      <rect x="6" y="14" width="12" height="7" />
    </>
  ),
  undo: <path d="M7 7 3 11l4 4M3 11h10.5a6.5 6.5 0 1 1 0 13H10" />,
  redo: <path d="M17 7l4 4-4 4M21 11H10.5a6.5 6.5 0 1 0 0 13H14" />,
  // Lucide "globe" (MIT) — the live globe panel.
  globe: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
      <path d="M2 12h20" />
    </>
  ),
  // A globe cut into gores: the cut lines over the map.
  globeCuts: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2v20" strokeDasharray="2 2.5" />
      <path
        d="M12 2a10 10 0 0 0-5 10 10 10 0 0 0 5 10"
        strokeDasharray="2 2.5"
      />
      <path
        d="M12 2a10 10 0 0 1 5 10 10 10 0 0 1-5 10"
        strokeDasharray="2 2.5"
      />
    </>
  ),
  // Lucide "history" (MIT) — a clock turning back, for the map's versions.
  history: (
    <>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l4 2" />
    </>
  ),
  grip: <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" />,
  folder: (
    <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4.6l1.8 2H19.5A1.5 1.5 0 0 1 21 9.5v8A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5Z" />
  ),
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8.5" cy="9.5" r="1.8" />
      <path d="m21 16-5.2-5.2a1 1 0 0 0-1.4 0L5 20" />
    </>
  ),
  download: (
    <>
      <path d="M12 3v12" />
      <path d="m7 10 5 5 5-5" />
      <path d="M4 19h16" />
    </>
  ),
  upload: (
    <>
      <path d="M12 15V3" />
      <path d="m7 8 5-5 5 5" />
      <path d="M4 19h16" />
    </>
  ),
  // ---- Brush Tool sub-tools & controls ----
  freeBrush: <path d="M4 17c2.5-5 5-7 7.5-4.5S16 16 20 7" />,
  edgeShape: (
    <path d="M5 9.5 6.8 7l2-.4L10 5l2.4.8L14 5l1.4 1.6 2.3.2.4 2.2 1.6 1.5-.9 2 .8 2.1-1.9 1.2-.4 2.2-2.2-.2-1.5 1.5-2-1-2 .9-1.4-1.8-2.2-.3.2-2.2L4.6 14l1-2Z" />
  ),
  gridBlock: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="1" />
      <path d="M9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16" />
    </>
  ),
  rect: <rect x="4.5" y="6" width="15" height="12" rx="1" />,
  ellipse: <ellipse cx="12" cy="12" rx="8" ry="6" />,
  polygon: <path d="m12 4 7.5 5.5-2.9 9H7.4l-2.9-9Z" />,
  eraser: (
    <>
      <path d="m7 20-3.3-3.3a1.4 1.4 0 0 1 0-2L14 4.4a1.4 1.4 0 0 1 2 0l3.6 3.6a1.4 1.4 0 0 1 0 2L10 19.6" />
      <path d="M7 20h13M9.3 9.3l5.4 5.4" />
    </>
  ),
  star: (
    <path d="m12 3.5 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8Z" />
  ),
  chevronDown: <path d="m6 9 6 6 6-6" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  // Lucide "pickaxe" (MIT) — a pick for the land tool (كريك).
  land: (
    <>
      <path d="m14 13-8.381 8.38a1 1 0 0 1-3.001-3L11 9.999" />
      <path d="M15.973 4.027A13 13 0 0 0 5.902 2.373c-1.398.342-1.092 2.158.277 2.601a19.9 19.9 0 0 1 5.822 3.024" />
      <path d="M16.001 11.999a19.9 19.9 0 0 1 3.024 5.824c.444 1.369 2.26 1.676 2.603.278A13 13 0 0 0 20 8.069" />
      <path d="M18.352 3.352a1.205 1.205 0 0 0-1.704 0l-5.296 5.296a1.205 1.205 0 0 0 0 1.704l2.296 2.296a1.205 1.205 0 0 0 1.704 0l5.296-5.296a1.205 1.205 0 0 0 0-1.704z" />
    </>
  ),
  water: (
    <>
      <path d="M3 9c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0" />
      <path d="M3 15c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0" />
    </>
  ),
  sliders: <path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M6 15v4" />,
};
export function Glyph({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name] ?? PATHS.select}
    </svg>
  );
}
