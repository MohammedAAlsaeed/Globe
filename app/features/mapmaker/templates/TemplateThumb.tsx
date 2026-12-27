"use client";
/**
 * A built-in template's card picture: the template itself, built with the
 * thumbnail seed and drawn as a small SVG sketch (land, lines and a mark
 * for each stamp), so the card always shows what the map will start as.
 */
import { memo } from "react";
import {
  THUMB_SEED,
  TEMPLATE_LAYERS,
  buildTemplateProject,
  type BuiltinTemplate,
} from "./procedural";
import type { MMLine, MMProject, MMStamp } from "../types";

const W = 360,
  H = 180;
const LOOK: Record<BuiltinTemplate, { land: string; edge: string }> = {
  fantasy: { land: "#a7b874", edge: "#3e3424" },
  city: { land: "#a9b97f", edge: "#4e5a3a" },
  antique: { land: "#ead9b2", edge: "#4a3420" },
};

const built = new Map<BuiltinTemplate, MMProject>();
function sample(id: BuiltinTemplate) {
  let p = built.get(id);
  if (!p) {
    p = buildTemplateProject(id, {
      name: id,
      resolutionTier: "low",
      aspect: "custom",
      cols: 40,
      rows: 20,
      lang: "en",
      seed: THUMB_SEED,
      layerNames: Object.fromEntries(
        TEMPLATE_LAYERS.map((k) => [k, k]),
      ) as Record<(typeof TEMPLATE_LAYERS)[number], string>,
    });
    built.set(id, p);
  }
  return p;
}

const path = (pts: { x: number; y: number }[], closed: boolean) =>
  pts
    .map(
      (p, i) =>
        `${i ? "L" : "M"}${(p.x * W).toFixed(1)} ${(p.y * H).toFixed(1)}`,
    )
    .join("") + (closed ? "Z" : "");

function Mark({ s, ink }: { s: MMStamp; ink: string }) {
  const set = s.asset.split(":")[1] ?? "",
    x = s.x * W,
    y = s.y * H,
    r = Math.max(1.2, s.size * W * 0.45);
  if (/peaks|ranges|hills/i.test(set))
    return (
      <path
        d={`M${x - r} ${y}L${x} ${y - r * 1.3}L${x + r} ${y}Z`}
        fill="#cdbb92"
        stroke={ink}
        strokeWidth={0.5}
      />
    );
  if (/woods|groves|olives/i.test(set))
    return <circle cx={x} cy={y - r * 0.6} r={r * 0.7} fill="#4f6b37" />;
  if (/houses|cottages/.test(set))
    return (
      <rect
        x={x - r * 0.6}
        y={y - r * 0.6}
        width={r * 1.2}
        height={r * 1.2}
        fill="#b5654a"
      />
    );
  if (set === "waves" || set === "whirlpool") return null;
  return <circle cx={x} cy={y - r * 0.4} r={r * 0.55} fill={ink} />;
}

function strokeOf(l: MMLine) {
  return l.mode === "color" ? l.stroke.color : "#5e4630";
}

export const TemplateThumb = memo(function TemplateThumb({
  id,
}: {
  id: BuiltinTemplate;
}) {
  const p = sample(id),
    look = LOOK[id];
  return (
    <svg
      className="mm-template-thumb"
      viewBox={`0 0 ${W} ${H}`}
      aria-hidden="true"
      focusable="false"
    >
      <rect width={W} height={H} fill={p.background} />
      {p.layers.map((layer) =>
        layer.objects.map((o) => {
          if (o.kind === "land")
            return (
              <path
                key={o.id}
                d={path(o.points, true)}
                fill={o.erase ? p.background : look.land}
                stroke={look.edge}
                strokeWidth={0.6}
                strokeLinejoin="round"
              />
            );
          if (o.kind === "line")
            return (
              <path
                key={o.id}
                d={path(o.nodes, o.closed)}
                fill="none"
                stroke={strokeOf(o)}
                strokeOpacity={Math.min(1, o.opacity + 0.2)}
                strokeWidth={Math.max(
                  0.35,
                  (o.mode === "color" ? o.stroke.width : 0.004) * W,
                )}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          if (o.kind === "stamp")
            return <Mark key={o.id} s={o} ink={look.edge} />;
          return null;
        }),
      )}
    </svg>
  );
});
