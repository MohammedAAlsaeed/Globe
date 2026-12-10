"use client";
/**
 * A short guided tour of the editor, shown the first time someone opens it
 * (and again from the keyboard menu's "Take the tour"). Each step lights up
 * one part of the editor — the tools, the canvas, the panels, the globe,
 * printing — with a sentence on what it is for.
 *
 * It only points: nothing is clicked or changed for the person, every step
 * can be skipped, and Esc, ← and → work as expected (mirrored in Arabic).
 * Whether it was seen is remembered on the device.
 */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useTranslation } from "react-i18next";

const SEEN_KEY = "idrisi-tour-v1";

/** Each step: what it lights up (a CSS selector; none = the middle of the
 * screen) and its words (tr<Name>Title / tr<Name>Body). */
export const TOUR_STEPS = [
  { name: "Welcome", target: null },
  { name: "Tools", target: ".mm-tool-rail" },
  { name: "Canvas", target: ".mm-canvas-wrap" },
  // On a narrow screen the panel is a drawer: its button in the rail stands in.
  {
    name: "Panels",
    target: ".mm-right-panel, .mm-rail-panes button:last-child",
  },
  { name: "Globe", target: '[data-tour="globe"]' },
  { name: "Print", target: ".mm-print-btn" },
  { name: "Help", target: '[data-tour="help"]' },
] as const;

// ---- seen / replay, shared by every editor on the page -------------------------------------
const listeners = new Set<() => void>();
let replay = false;
function seen() {
  if (replay) return false;
  try {
    return localStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return true; // no storage: don't nag on every visit
  }
}
function emit() {
  for (const l of listeners) l();
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}
/** Shows the tour again (the menu's "Take the tour"). */
export function replayTour() {
  replay = true;
  emit();
}
function finish() {
  replay = false;
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    // remembered for this page only
  }
  emit();
}

type Box = { x: number; y: number; w: number; h: number };
const PAD = 6,
  CARD_W = 300,
  GAP = 14;

/** Where the card goes: beside the lit part, inside the window. */
function placeCard(box: Box | null, vw: number, vh: number, cardH: number) {
  const clampX = (x: number) => Math.max(12, Math.min(vw - CARD_W - 12, x)),
    clampY = (y: number) => Math.max(12, Math.min(vh - cardH - 12, y));
  if (!box)
    return { left: clampX((vw - CARD_W) / 2), top: clampY((vh - cardH) / 2) };
  const right = box.x + box.w + GAP,
    left = box.x - GAP - CARD_W,
    below = box.y + box.h + GAP;
  if (right + CARD_W <= vw - 12) return { left: right, top: clampY(box.y) };
  if (left >= 12) return { left, top: clampY(box.y) };
  if (below + cardH <= vh - 12) return { left: clampX(box.x), top: below };
  return { left: clampX(box.x), top: clampY(box.y - GAP - cardH) };
}

export function EditorTour() {
  const { t, i18n } = useTranslation();
  const open = !useSyncExternalStore(subscribe, seen, () => true);
  const [step, setStep] = useState(0),
    [box, setBox] = useState<Box | null>(null),
    [view, setView] = useState({ w: 1280, h: 800 }),
    [cardH, setCardH] = useState(180),
    card = useRef<HTMLDivElement>(null),
    next = useRef<HTMLButtonElement>(null);
  const rtl = i18n.dir?.() === "rtl";
  const s = TOUR_STEPS[Math.min(step, TOUR_STEPS.length - 1)],
    last = step >= TOUR_STEPS.length - 1;

  const close = useCallback(() => {
    finish();
    setStep(0);
  }, []);

  // Follow the lit part as the window (or the editor's layout) changes.
  useEffect(() => {
    if (!open) return;
    let frame = 0;
    const measure = () => {
      // The first match that is on screen (a target may list fallbacks).
      const r = s.target
        ? [...document.querySelectorAll(s.target)]
            .map((el) => el.getBoundingClientRect())
            .find((b) => b.width > 0)
        : undefined;
      setBox(
        r && r.width > 0
          ? {
              x: r.left - PAD,
              y: r.top - PAD,
              w: r.width + PAD * 2,
              h: r.height + PAD * 2,
            }
          : null,
      );
      setView({ w: window.innerWidth, h: window.innerHeight });
      if (card.current) setCardH(card.current.offsetHeight);
    };
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    later();
    window.addEventListener("resize", later);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", later);
    };
  }, [open, s.target]);

  useEffect(() => {
    if (open) next.current?.focus();
  }, [open, step]);

  if (!open) return null;
  const go = (d: number) =>
    d > 0 && last ? close() : setStep((i) => Math.max(0, i + d));
  const pos = placeCard(box, view.w, view.h, cardH);
  return (
    <div className="mm-tour" role="presentation">
      {box ? (
        <div
          className="mm-tour-spot"
          style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
        />
      ) : (
        <div className="mm-tour-dim" />
      )}
      <div
        ref={card}
        className="mm-tour-card"
        role="dialog"
        aria-modal="false"
        aria-labelledby="mm-tour-title"
        aria-describedby="mm-tour-body"
        style={pos}
        onKeyDown={(e) => {
          if (e.key === "Escape") close();
          else if (e.key === "ArrowRight") go(rtl ? -1 : 1);
          else if (e.key === "ArrowLeft") go(rtl ? 1 : -1);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <span className="mm-tour-count">
          {t("trStep", { n: step + 1, of: TOUR_STEPS.length })}
        </span>
        <h2 id="mm-tour-title">{t(`tr${s.name}Title`)}</h2>
        <p id="mm-tour-body">{t(`tr${s.name}Body`)}</p>
        <div className="mm-tour-dots" aria-hidden="true">
          {TOUR_STEPS.map((x, i) => (
            <span key={x.name} className={i === step ? "on" : ""} />
          ))}
        </div>
        <div className="mm-tour-actions">
          <button type="button" className="mm-tour-skip" onClick={close}>
            {last ? t("trClose") : t("trSkip")}
          </button>
          {step > 0 && (
            <button type="button" onClick={() => go(-1)}>
              {t("trBack")}
            </button>
          )}
          <button
            ref={next}
            type="button"
            className="mm-tour-next"
            onClick={() => go(1)}
          >
            {last ? t("trDone") : step === 0 ? t("trStart") : t("trNext")}
          </button>
        </div>
      </div>
    </div>
  );
}
