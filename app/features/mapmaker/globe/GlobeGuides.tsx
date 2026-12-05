"use client";
/**
 * The globe guides drawn over the map while designing (editor-only: they
 * sit in the overlay layer, which is never part of a capture or export).
 *
 *  - Cut lines: where the printed gores will be cut apart, numbered at the
 *    equator as the print studio numbers its gores.
 *  - Polar zones: past 60° the printed detail is half as wide or less;
 *    past 75° a quarter or less, close to where all the gores meet.
 *  - Texts the globe would split or squeeze, outlined (see GlobePanel's
 *    checks).
 *
 * Everything is in stage (display) pixels and drawn with fixed-width
 * strokes, so the guides look the same at every zoom.
 */
import { memo, useEffect, useRef } from "react";
import Konva from "konva";
import { Circle, Group, Line, Rect, Text } from "react-konva";
import { prefersReducedMotion } from "../controls";
import {
  goreCentres,
  latitudeAt,
  mapToV,
  polarZones,
  seams,
  vAt,
  vToMap,
  type Box,
  type GlobeIssue,
  type MMGlobe,
  type Placement,
} from "./guides";

const CUT = "#e0a458",
  POLE = "rgba(214, 84, 64, 0.22)",
  SQUEEZED = "rgba(224, 164, 88, 0.12)",
  ISSUE = "#ff6b5b";

export const GlobeGuides = memo(function GlobeGuides({
  W,
  H,
  place,
  globe,
  issues,
}: {
  /** Stage (display) size of the map. */
  W: number;
  H: number;
  place: Placement;
  globe: MMGlobe;
  /** Texts with a problem, boxes in map fractions. */
  issues: { id: string; box: Box; kinds: GlobeIssue[] }[];
}) {
  const cuts = seams(place, globe),
    zones = polarZones(place),
    equator = vToMap(vAt(0), place),
    centres = goreCentres(place, globe),
    goreWidth = (W / (place.u1 - place.u0)) * (1 / globe.gores);
  const label = (y: number, lat: number, below: boolean) => (
    <Text
      x={6}
      y={below ? y * H + 4 : y * H - 15}
      text={`${Math.abs(Math.round(lat))}°`}
      fontSize={11}
      fill="rgba(255,255,255,0.75)"
      shadowColor="#000"
      shadowBlur={3}
      shadowOpacity={0.8}
    />
  );
  return (
    <Group listening={false}>
      {zones.map((z, i) => (
        <Group key={`z${i}`}>
          <Rect
            x={0}
            y={z.y0 * H}
            width={W}
            height={(z.y1 - z.y0) * H}
            fill={z.level === "pole" ? POLE : SQUEEZED}
          />
          {/* The zone's edge towards the equator, with its latitude. */}
          {(() => {
            const y = z.hemisphere === "north" ? z.y1 : z.y0;
            if (y <= 0.001 || y >= 0.999) return null;
            const lat = latitudeAt(mapToV(y, place));
            return (
              <>
                <Line
                  points={[0, y * H, W, y * H]}
                  stroke={z.level === "pole" ? "#d65440" : CUT}
                  strokeWidth={1}
                  dash={[2, 4]}
                  opacity={0.8}
                />
                {label(y, lat, z.hemisphere === "south")}
              </>
            );
          })()}
        </Group>
      ))}
      {equator > 0 && equator < 1 && (
        <Line
          points={[0, equator * H, W, equator * H]}
          stroke="rgba(255,255,255,0.35)"
          strokeWidth={1}
          dash={[6, 6]}
        />
      )}
      {cuts.map((x, i) => (
        <Line
          key={`c${i}`}
          points={[x * W, 0, x * W, H]}
          stroke={CUT}
          strokeWidth={1.5}
          dash={[8, 5]}
          opacity={0.9}
          shadowColor="#000"
          shadowBlur={2}
          shadowOpacity={0.6}
        />
      ))}
      {goreWidth >= 22 &&
        equator > 0 &&
        equator < 1 &&
        centres.map((c) => (
          <Text
            key={`n${c.n}`}
            x={c.x * W - 12}
            y={equator * H + 5}
            width={24}
            align="center"
            text={String(c.n)}
            fontSize={11}
            fontStyle="bold"
            fill={CUT}
            shadowColor="#000"
            shadowBlur={3}
            shadowOpacity={0.9}
          />
        ))}
      {issues.map(({ id, box, kinds }) => (
        <Rect
          key={id}
          x={box.x0 * W - 4}
          y={box.y0 * H - 4}
          width={(box.x1 - box.x0) * W + 8}
          height={(box.y1 - box.y0) * H + 8}
          stroke={kinds.includes("seam") ? ISSUE : CUT}
          strokeWidth={1.5}
          dash={[4, 3]}
          cornerRadius={3}
        />
      ))}
    </Group>
  );
});

/** A ring that widens and fades where a place picked on the globe is. */
export function GlobePing({
  x,
  y,
  onDone,
}: {
  x: number;
  y: number;
  onDone: () => void;
}) {
  const ring = useRef<Konva.Circle>(null),
    done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    const node = ring.current;
    if (!node) return;
    const still = prefersReducedMotion();
    const tween = new Konva.Tween({
      node,
      duration: still ? 1.2 : 0.9,
      radius: still ? 14 : 46,
      opacity: 0,
      easing: Konva.Easings.EaseOut,
      onFinish: () => done.current(),
    });
    tween.play();
    return () => tween.destroy();
  }, []);
  return (
    <Circle
      ref={ring}
      x={x}
      y={y}
      radius={10}
      stroke={CUT}
      strokeWidth={3}
      opacity={1}
      listening={false}
    />
  );
}
