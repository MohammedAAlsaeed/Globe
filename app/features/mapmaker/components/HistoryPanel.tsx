"use client";
/**
 * The History tab: every kept undo step, named ("Added stamp ×12"), oldest
 * first. Clicking one takes the map straight back (or forward) to it; the
 * steps after the current one stay, greyed, until a new change replaces
 * them — exactly what Ctrl+Z and Ctrl+Shift+Z walk through.
 */
import { memo, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Glyph } from "../glyphs";
import { stepLabel, type StepLabel } from "../hooks/historyLabels";
import { HISTORY_LIMIT } from "../hooks/useHistory";
import type { MMProject } from "../types";

const GLYPH: Record<string, string> = {
  stamp: "stamp",
  text: "text",
  line: "line",
  shape: "shape",
  land: "land",
  water: "water",
  paint: "brush",
  brush: "brush",
  erasure: "eraser",
};
function glyphOf(l: StepLabel) {
  if (l.key.startsWith("hsLayer")) return "layers";
  if (l.key === "hsGlobe") return "globe";
  if (l.key === "hsStart") return "history";
  return GLYPH[String(l.vars.kind)] ?? "objects";
}

export const HistoryPanel = memo(function HistoryPanel({
  past,
  present,
  future,
  onJump,
}: {
  past: MMProject[];
  present: MMProject;
  future: MMProject[];
  onJump: (index: number) => void;
}) {
  const { t } = useTranslation();
  const steps = [...past, present, ...future],
    now = past.length,
    list = useRef<HTMLOListElement>(null);
  // Keep the current step in view as steps are added or walked.
  useEffect(() => {
    list.current
      ?.querySelector(".current")
      ?.scrollIntoView({ block: "nearest" });
  }, [now, steps.length]);
  const text = (l: StepLabel) =>
    t(l.key, {
      ...l.vars,
      kind: l.vars.kind ? t(`hsKind_${l.vars.kind}`) : "",
    });
  return (
    <div className="mm-history-tab">
      <p className="mm-history-hint">{t("hsHint")}</p>
      <ol className="mm-history-list" ref={list}>
        {steps.map((snap, i) => {
          const l: StepLabel =
            i === 0
              ? {
                  key: past.length >= HISTORY_LIMIT ? "hsOlder" : "hsStart",
                  vars: {},
                }
              : stepLabel(steps[i - 1], snap);
          return (
            <li key={i}>
              <button
                type="button"
                className={`mm-history-step ${i === now ? "current" : ""} ${i > now ? "undone" : ""}`}
                aria-current={i === now ? "step" : undefined}
                onClick={() => onJump(i)}
              >
                <Glyph name={glyphOf(l)} size={14} />
                <span dir="auto">{text(l)}</span>
              </button>
            </li>
          );
        })}
      </ol>
      {future.length > 0 && (
        <p className="mm-history-hint">{t("hsUndone", { n: future.length })}</p>
      )}
    </div>
  );
});
