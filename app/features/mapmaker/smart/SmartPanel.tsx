"use client";
/** The Stamp panel's smart brushes: which one is in use, its mixes of
 * stamps and how it lays them out (see ./state). */
import { Glyph } from "../glyphs";
import { Section, Slider, Toggle } from "../components/EditorControls";
import { stampSet, type StampSet } from "../stamps/catalog";
import { StampThumb } from "../stamps/StampThumb";
import {
  CITY_MIXES,
  FOREST_MIXES,
  MAX_MIX,
  MOUNTAIN_MIXES,
  SMART_DEFAULTS as D,
  SMART_KINDS,
  SMART_RANGES as R,
  presetWeight,
  sameMix,
  type Mix,
  type SmartKind,
  type SmartState,
} from "./state";

type T = (k: string, opts?: Record<string, unknown>) => string;
/** Which list a set picked in the catalog goes to. */
export type MixTarget = "main" | "hills" | "landmark";

const GLYPH: Record<SmartKind, string> = {
  forest: "tree",
  mountains: "mountains",
  city: "town",
};
const pct = (v: number) => `${Math.round(v * 100)}%`;

export interface SmartControl {
  state: SmartState;
  onChange: (next: SmartState) => void;
  /** Lays the last stroke out again; null when it isn't on the map. */
  onAgain: (() => void) | null;
}

/** Single stamps, or one of the smart brushes. */
export function SmartKinds({ control, t }: { control: SmartControl; t: T }) {
  const { state, onChange } = control;
  return (
    <div
      className="mm-bp-modes mm-sb-kinds"
      role="radiogroup"
      aria-label={t("sbKinds")}
    >
      {[null, ...SMART_KINDS].map((k) => (
        <button
          key={k ?? "stamps"}
          className={state.kind === k ? "active" : ""}
          role="radio"
          aria-checked={state.kind === k}
          onClick={() => onChange({ ...state, kind: k })}
        >
          <Glyph name={k ? GLYPH[k] : "stamp"} size={18} />
          <span>{t(`sbKind_${k ?? "stamps"}`)}</span>
        </button>
      ))}
    </div>
  );
}

function MixRows({
  mix,
  onChange,
  onAdd,
  label,
  t,
}: {
  mix: Mix;
  onChange: (m: Mix) => void;
  onAdd: () => void;
  label: (s: StampSet) => string;
  t: T;
}) {
  const total = mix.reduce((n, i) => n + i.weight, 0) || 1;
  return (
    <div className="mm-sb-mix">
      {mix.map((item) => {
        const set = stampSet(item.set),
          name = set ? label(set) : t("stcNone");
        return (
          <div className="mm-sb-row" key={item.set}>
            <span className="mm-sb-art">
              {set && (
                <StampThumb
                  asset={set.assets[0]}
                  ink={set.vector ? set.ink : undefined}
                  fill={set.vector ? set.fill : undefined}
                  size={64}
                />
              )}
            </span>
            <div className="mm-sb-share">
              <Slider
                label={name}
                value={item.weight}
                defaultValue={presetWeight(mix, item.set)}
                min={0}
                max={100}
                step={1}
                onChange={(weight) =>
                  onChange(mix.map((i) => (i === item ? { ...i, weight } : i)))
                }
                // Shown, and typed, as its share of the whole mix.
                format={(v) => pct(v / (total - item.weight + v || 1))}
                parse={(share) =>
                  share >= 100
                    ? 100
                    : (Math.max(0, share) * (total - item.weight)) /
                      (100 - share)
                }
              />
            </div>
            <button
              className="mm-sb-remove"
              title={t("sbRemove", { name })}
              aria-label={t("sbRemove", { name })}
              disabled={mix.length === 1}
              onClick={() => onChange(mix.filter((i) => i !== item))}
            >
              <Glyph name="close" size={11} />
            </button>
          </div>
        );
      })}
      {mix.length < MAX_MIX && (
        <button className="mm-pill mm-names-arrange" onClick={onAdd}>
          <Glyph name="plus" size={12} />
          {t("sbAdd")}
        </button>
      )}
    </div>
  );
}

function Presets({
  names,
  current,
  onPick,
  t,
}: {
  names: string[];
  current: (name: string) => boolean;
  onPick: (name: string) => void;
  t: T;
}) {
  return (
    <div className="mm-sb-presets">
      {names.map((n) => (
        <button
          key={n}
          className={`mm-pill ${current(n) ? "selected" : ""}`}
          aria-pressed={current(n)}
          onClick={() => onPick(n)}
        >
          {t(`sbMix_${n}`)}
        </button>
      ))}
    </div>
  );
}

export function SmartPanel({
  control,
  onBrowse,
  label,
  mapWidthPx,
  t,
}: {
  control: SmartControl;
  /** Opens the Stamp Catalog to choose a set for one of the lists. */
  onBrowse: (target: MixTarget) => void;
  label: (s: StampSet) => string;
  mapWidthPx: number;
  t: T;
}) {
  const { state: s, onChange, onAgain } = control;
  if (!s.kind) return null;
  const px = (v: number) => `${Math.max(1, Math.round(v * mapWidthPx))} px`;
  const forest = (p: Partial<SmartState["forest"]>) =>
      onChange({ ...s, forest: { ...s.forest, ...p } }),
    mountains = (p: Partial<SmartState["mountains"]>) =>
      onChange({ ...s, mountains: { ...s.mountains, ...p } }),
    city = (p: Partial<SmartState["city"]>) =>
      onChange({ ...s, city: { ...s.city, ...p } });
  const share = (
    key: string,
    value: number,
    defaultValue: number,
    set: (v: number) => void,
  ) => (
    <Slider
      label={t(key)}
      value={value}
      defaultValue={defaultValue}
      min={R.share[0]}
      max={R.share[1]}
      step={0.05}
      onChange={set}
      format={pct}
    />
  );
  const size = (
    value: number,
    defaultValue: number,
    set: (v: number) => void,
  ) => (
    <Slider
      label={t("sbSize")}
      value={value}
      defaultValue={defaultValue}
      min={R.size[0]}
      max={R.size[1]}
      step={0.05}
      onChange={set}
      format={pct}
    />
  );
  const landmark = s.city.landmark ? stampSet(s.city.landmark) : undefined;
  return (
    <>
      <p className="mm-bp-hint">{t(`sbHint_${s.kind}`)}</p>
      <button
        className="mm-pill mm-names-arrange"
        disabled={!onAgain}
        title={t("sbAgainHint")}
        onClick={() => onAgain?.()}
      >
        <Glyph name="shuffle" size={13} />
        {t("sbAgain")}
      </button>

      {s.kind === "forest" && (
        <>
          <Section title={t("sbTrees")} open>
            <Presets
              names={Object.keys(FOREST_MIXES)}
              current={(n) => sameMix(s.forest.trees, FOREST_MIXES[n])}
              onPick={(n) => forest({ trees: FOREST_MIXES[n] })}
              t={t}
            />
            <MixRows
              mix={s.forest.trees}
              onChange={(trees) => forest({ trees })}
              onAdd={() => onBrowse("main")}
              label={label}
              t={t}
            />
          </Section>
          <Section title={t("sbLayout")} open>
            <Slider
              label={t("sbArea")}
              value={s.forest.area}
              defaultValue={D.forest.area}
              min={R.area[0]}
              max={R.area[1]}
              step={0.005}
              onChange={(area) => forest({ area })}
              format={px}
            />
            {size(s.forest.size, D.forest.size, (v) => forest({ size: v }))}
            {share("sbDensity", s.forest.density, D.forest.density, (v) =>
              forest({ density: v }),
            )}
            {share("sbPatchy", s.forest.patchy, D.forest.patchy, (v) =>
              forest({ patchy: v }),
            )}
            {share("sbEdge", s.forest.edge, D.forest.edge, (v) =>
              forest({ edge: v }),
            )}
          </Section>
        </>
      )}

      {s.kind === "mountains" && (
        <>
          <Section title={t("sbPeaks")} open>
            <Presets
              names={Object.keys(MOUNTAIN_MIXES)}
              current={(n) =>
                sameMix(s.mountains.peaks, MOUNTAIN_MIXES[n].peaks) &&
                sameMix(s.mountains.hills, MOUNTAIN_MIXES[n].hills)
              }
              onPick={(n) => mountains(MOUNTAIN_MIXES[n])}
              t={t}
            />
            <MixRows
              mix={s.mountains.peaks}
              onChange={(peaks) => mountains({ peaks })}
              onAdd={() => onBrowse("main")}
              label={label}
              t={t}
            />
          </Section>
          <Section title={t("sbHills")}>
            <MixRows
              mix={s.mountains.hills}
              onChange={(hills) => mountains({ hills })}
              onAdd={() => onBrowse("hills")}
              label={label}
              t={t}
            />
          </Section>
          <Section title={t("sbLayout")} open>
            <Slider
              label={t("sbBreadth")}
              value={s.mountains.breadth}
              defaultValue={D.mountains.breadth}
              min={R.breadth[0]}
              max={R.breadth[1]}
              step={0.005}
              onChange={(breadth) => mountains({ breadth })}
              format={px}
            />
            {size(s.mountains.size, D.mountains.size, (v) =>
              mountains({ size: v }),
            )}
            {share("sbDensity", s.mountains.density, D.mountains.density, (v) =>
              mountains({ density: v }),
            )}
            {share(
              "sbFoothills",
              s.mountains.foothills,
              D.mountains.foothills,
              (v) => mountains({ foothills: v }),
            )}
          </Section>
        </>
      )}

      {s.kind === "city" && (
        <>
          <Section title={t("sbBuildings")} open>
            <Presets
              names={Object.keys(CITY_MIXES)}
              current={(n) =>
                sameMix(s.city.buildings, CITY_MIXES[n].buildings) &&
                s.city.landmark === CITY_MIXES[n].landmark
              }
              onPick={(n) => city(CITY_MIXES[n])}
              t={t}
            />
            <MixRows
              mix={s.city.buildings}
              onChange={(buildings) => city({ buildings })}
              onAdd={() => onBrowse("main")}
              label={label}
              t={t}
            />
          </Section>
          <Section title={t("sbLandmark")} open>
            <div className="mm-sb-row">
              <span className="mm-sb-art">
                {landmark && (
                  <StampThumb
                    asset={landmark.assets[0]}
                    ink={landmark.vector ? landmark.ink : undefined}
                    fill={landmark.vector ? landmark.fill : undefined}
                    size={64}
                  />
                )}
              </span>
              <b>{landmark ? label(landmark) : t("sbNoLandmark")}</b>
              <button className="mm-pill" onClick={() => onBrowse("landmark")}>
                {t("sbChoose")}
              </button>
              {landmark && (
                <button
                  className="mm-sb-remove"
                  title={t("sbRemove", { name: label(landmark) })}
                  aria-label={t("sbRemove", { name: label(landmark) })}
                  onClick={() => city({ landmark: null })}
                >
                  <Glyph name="close" size={11} />
                </button>
              )}
            </div>
          </Section>
          <Section title={t("sbLayout")} open>
            {size(s.city.size, D.city.size, (v) => city({ size: v }))}
            {share("sbDensity", s.city.density, D.city.density, (v) =>
              city({ density: v }),
            )}
            {share("sbStreets", s.city.streets, D.city.streets, (v) =>
              city({ streets: v }),
            )}
            <Toggle
              label={t("sbWalls")}
              checked={s.city.walls}
              onChange={(walls) => city({ walls })}
            />
          </Section>
        </>
      )}
      <Toggle
        label={t("sbAvoid")}
        checked={s.avoid}
        onChange={(avoid) => onChange({ ...s, avoid })}
      />
      <p className="mm-bp-hint">{t("sbAvoidHint")}</p>
    </>
  );
}
