"use client";
/** The Text panel's "Names on the map": which names show, and finding room
 * for those that overlap (see ./names). Settings of the whole map. */
import { Glyph } from "../glyphs";
import { Section, Slider, Toggle } from "../components/EditorControls";
import type { MMNames } from "../types";
import { DEFAULT_NAMES } from "./names";

type T = (k: string, opts?: Record<string, unknown>) => string;

export interface NamesControl {
  names: MMNames;
  onChange: (patch: Partial<MMNames>, coalesce?: string) => void;
  /** Not shown now: for the zoom, and for overlapping another name. */
  beyond: number;
  overlapped: number;
  onArrange: () => void;
}

export function NamesSection({
  control,
  open,
  t,
}: {
  control: NamesControl;
  open: boolean;
  t: T;
}) {
  const { names, onChange, beyond, overlapped, onArrange } = control;
  return (
    <Section title={t("nmTitle")} open={open}>
      <Toggle
        label={t("nmByZoom")}
        checked={names.byZoom}
        onChange={(byZoom) => onChange({ byZoom })}
      />
      <p className="mm-bp-hint">{t("nmByZoomHint")}</p>
      {names.byZoom && (
        <>
          <Slider
            label={t("nmDetail")}
            defaultValue={DEFAULT_NAMES.detail}
            value={names.detail}
            min={1}
            max={4}
            step={0.1}
            onChange={(detail) => onChange({ detail }, "names-detail")}
            format={(v) => `×${v.toFixed(1)}`}
          />
          {beyond > 0 && (
            <p className="mm-bp-hint">{t("nmBeyond", { n: beyond })}</p>
          )}
        </>
      )}
      <Toggle
        label={t("nmAvoid")}
        checked={names.avoid}
        onChange={(avoid) => onChange({ avoid })}
      />
      <p className="mm-bp-hint">
        {names.avoid
          ? overlapped
            ? t("nmOverlapped", { n: overlapped })
            : t("nmNoOverlap")
          : t("nmAvoidHint")}
      </p>
      <button
        className="mm-pill mm-names-arrange"
        onClick={onArrange}
        title={t("nmArrangeHint")}
      >
        <Glyph name="auto" size={13} />
        {t("nmArrange")}
      </button>
    </Section>
  );
}
