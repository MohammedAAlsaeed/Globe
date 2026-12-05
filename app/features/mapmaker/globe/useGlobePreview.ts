"use client";
/**
 * Everything the editor knows about printing the map as a globe, in one
 * place: whether the guides and the 3D panel are shown (remembered on the
 * device), the map's gore settings (an undoable part of the map), which
 * texts the cut lines would split or the poles would squeeze, and the
 * offset that would free them.
 *
 * The texts are measured from the stage as drawn (their real outlines,
 * curved or not), a moment after the map changes, and only while the globe
 * is shown.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type RefObject,
} from "react";
import type Konva from "konva";
import type { GlobeTextIssue } from "./GlobePanel";
import {
  boxIssues,
  globeOf,
  offsetAvoiding,
  placement,
  polarZones,
  seams,
  type Box,
  type GlobeIssue,
} from "./guides";
import { loadGlobeView, saveGlobeView, type GlobeView } from "./view";
import type { MMGlobe, MMProject } from "../types";

export type MeasuredIssue = GlobeTextIssue & { box: Box };

export function useGlobePreview({
  project,
  setProject,
  stageRef,
  W,
  H,
}: {
  project: MMProject;
  /** The editor's undoable project update. */
  setProject: (updater: (p: MMProject) => MMProject, coalesce?: string) => void;
  stageRef: RefObject<Konva.Stage | null>;
  /** The map's size on screen (stage pixels). */
  W: number;
  H: number;
}) {
  const [view, setViewState] = useState<GlobeView>(loadGlobeView);
  const setView = useCallback(
    (patch: Partial<GlobeView> | ((v: GlobeView) => Partial<GlobeView>)) => {
      setViewState((v) => {
        const next = {
          ...v,
          ...(typeof patch === "function" ? patch(v) : patch),
        };
        saveGlobeView(next);
        return next;
      });
    },
    [],
  );
  const [issues, setIssues] = useState<MeasuredIssue[]>([]);
  /** A place on the map just picked on the globe, marked for a moment. */
  const [ping, setPing] = useState<{ x: number; y: number; at: number } | null>(
    null,
  );

  const globe = globeOf(project),
    place = useMemo(
      () => placement(project.width, project.height, globe.fit),
      [project.width, project.height, globe.fit],
    ),
    active = view.guides || view.panel;

  /** Changes the map's globe settings (an undoable edit, saved with the map). */
  const setGlobe = useCallback(
    (patch: Partial<MMGlobe>, coalesce?: string) =>
      setProject(
        (p) => ({
          ...p,
          globe: { ...globeOf(p), ...patch },
          updatedAt: Date.now(),
        }),
        coalesce,
      ),
    [setProject],
  );

  // Each text's outline, against the cut lines and the polar zones.
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => {
      const stage = stageRef.current;
      if (!stage || W <= 0 || H <= 0) return;
      const cuts = seams(place, globe),
        zones = polarZones(place),
        found: MeasuredIssue[] = [];
      for (const layer of project.layers) {
        if (!layer.visible) continue;
        for (const o of layer.objects) {
          if (o.kind !== "text" || o.hidden || !o.text.trim()) continue;
          const node = stage.findOne((n: Konva.Node) => n.id() === o.id);
          if (!node) continue;
          const r = node.getClientRect({ relativeTo: stage }),
            box: Box = {
              x0: r.x / W,
              y0: r.y / H,
              x1: (r.x + r.width) / W,
              y1: (r.y + r.height) / H,
            };
          // Wholly off the map: not printed.
          if (box.x1 <= 0 || box.x0 >= 1 || box.y1 <= 0 || box.y0 >= 1)
            continue;
          const kinds: GlobeIssue[] = boxIssues(box, cuts, zones);
          if (kinds.length)
            found.push({
              id: o.id,
              label: (o.name || o.text).replace(/\s+/g, " ").slice(0, 40),
              kinds,
              box,
            });
        }
      }
      // Split texts first: they matter most.
      found.sort(
        (a, b) => +b.kinds.includes("seam") - +a.kinds.includes("seam"),
      );
      setIssues(found);
    }, 250);
    return () => clearTimeout(timer);
    // `globe` is read through its fields.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    active,
    project.layers,
    W,
    H,
    place,
    globe.gores,
    globe.offset,
    stageRef,
  ]);

  /** An offset that frees every split text, when one exists. */
  const suggestedOffset = useMemo(() => {
    const split = issues.filter((i) => i.kinds.includes("seam"));
    if (!split.length) return null;
    const offset = offsetAvoiding(
      split.map((i) => i.box),
      place,
      globe,
    );
    return offset === null || offset === globe.offset ? null : offset;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [issues, place, globe.gores, globe.offset]);

  return {
    view,
    setView,
    issues,
    ping,
    setPing,
    globe,
    place,
    /** Guides or panel shown: the map is being designed as a globe. */
    active,
    setGlobe,
    suggestedOffset,
  };
}
