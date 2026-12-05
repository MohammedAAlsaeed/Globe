"use client";
/**
 * The live globe beside the map: the map as it will be printed, on a 3D
 * sphere that follows the drawing (refreshed a moment after each edit), the
 * globe's settings (gores, where they are cut, how a map that isn't 2:1 goes
 * round) and what printing it as a globe would do to the map's texts.
 *
 * Loaded on demand (Three.js is large): the editor imports it only when the
 * panel is opened.
 *
 * Double-clicking the globe goes to that place on the map.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { needsFit } from "../../studio/domain/fit";
import { Glyph } from "../glyphs";
import { Slider } from "../components/EditorControls";
import {
  DEFAULT_MM_GLOBE,
  MAX_GORES,
  MIN_GORES,
  POLE_LATITUDE,
  SQUEEZED_LATITUDE,
  mapPointAt,
  placement,
  type GlobeIssue,
  type MMGlobe,
} from "./guides";

/** Texture width of the globe (2:1). */
const TEXTURE_W = 2048;
/** How long drawing must pause before the globe is redrawn (ms). */
const REFRESH_DELAY = 700;

export interface GlobeTextIssue {
  id: string;
  /** What the person sees: the text itself (or its name). */
  label: string;
  kinds: GlobeIssue[];
}

/** A latitude circle or a meridian on the sphere, as a line. */
function sphereLine(points: THREE.Vector3[], material: THREE.Material) {
  return new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(points),
    material,
  );
}
/** The sphere's point at texture coordinates (u, v), radius r (SphereGeometry's own mapping). */
function spherePoint(u: number, v: number, r: number) {
  const phi = u * Math.PI * 2,
    theta = v * Math.PI;
  return new THREE.Vector3(
    -r * Math.cos(phi) * Math.sin(theta),
    r * Math.cos(theta),
    r * Math.sin(phi) * Math.sin(theta),
  );
}

export default function GlobePanel({
  capture,
  changeKey,
  mapWidth,
  mapHeight,
  background,
  globe,
  onGlobeChange,
  guides,
  onToggleGuides,
  issues,
  suggestedOffset,
  onFocusText,
  onJump,
  onPrint,
  printing,
  onClose,
}: {
  /** The map drawn at most this wide, without the editor's guides. */
  capture: (maxWidth: number) => Promise<HTMLCanvasElement | null>;
  /** Changes whenever the map does (the project). */
  changeKey: unknown;
  mapWidth: number;
  mapHeight: number;
  /** The map's sea, around a map that isn't 2:1. */
  background: string;
  globe: MMGlobe;
  onGlobeChange: (patch: Partial<MMGlobe>, coalesce?: string) => void;
  guides: boolean;
  onToggleGuides: () => void;
  issues: GlobeTextIssue[];
  /** An offset that frees every text from the cut lines (null: none, or none needed). */
  suggestedOffset: number | null;
  onFocusText: (id: string) => void;
  /** Goes to a point of the map (fractions of it). */
  onJump: (x: number, y: number) => void;
  onPrint: () => void;
  printing: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null),
    [failed, setFailed] = useState(false),
    [spin, setSpin] = useState(false),
    [large, setLarge] = useState(false);
  const place = useMemo(
    () => placement(mapWidth, mapHeight, globe.fit),
    [mapWidth, mapHeight, globe.fit],
  );
  // What the globe shows: the map, sea and placement it was last drawn from.
  const [shown, setShown] = useState<readonly unknown[] | null>(null),
    wanted = [changeKey, background, place] as const,
    updating = !shown || shown.some((v, i) => v !== wanted[i]);

  // The scene lives as long as the panel; settings and the map update it.
  const scene = useRef<{
    texture: THREE.CanvasTexture;
    canvas: HTMLCanvasElement;
    guides: THREE.Group;
    controls: OrbitControls;
    invalidate: () => void;
  } | null>(null);
  // The latest callbacks, for the scene's own event handlers.
  const latest = useRef({ onJump, place });
  useEffect(() => {
    latest.current = { onJump, place };
  });

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      queueMicrotask(() => setFailed(true));
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    const world = new THREE.Scene(),
      camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
    camera.position.set(0, 0.35, 4.3);

    const canvas = document.createElement("canvas");
    canvas.width = TEXTURE_W;
    canvas.height = TEXTURE_W / 2;
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const geometry = new THREE.SphereGeometry(1, 128, 96),
      material = new THREE.MeshBasicMaterial({ map: texture }),
      sphere = new THREE.Mesh(geometry, material);
    // The map's middle (u = ½) faces the camera.
    const globeGroup = new THREE.Group();
    globeGroup.rotation.y = -Math.PI / 2;
    globeGroup.add(sphere);
    const guideGroup = new THREE.Group();
    globeGroup.add(guideGroup);
    world.add(globeGroup);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enablePan = false;
    controls.minDistance = 1.8;
    controls.maxDistance = 8;
    controls.autoRotateSpeed = 1.2;

    let dirty = true,
      frame = 0;
    const invalidate = () => {
      dirty = true;
    };
    controls.addEventListener("change", invalidate);
    const animate = () => {
      frame = requestAnimationFrame(animate);
      // update() turns the globe while it glides or spins.
      if (controls.update() || dirty) {
        dirty = false;
        renderer.render(world, camera);
      }
    };
    const observer = new ResizeObserver(() => {
      const w = el.clientWidth,
        h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      invalidate();
    });
    observer.observe(el);

    // Double-click: the place under the pointer, on the map.
    const ray = new THREE.Raycaster(),
      pointer = new THREE.Vector2();
    const onDblClick = (e: MouseEvent) => {
      const r = renderer.domElement.getBoundingClientRect();
      pointer.set(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        -((e.clientY - r.top) / r.height) * 2 + 1,
      );
      ray.setFromCamera(pointer, camera);
      const hit = ray.intersectObject(sphere)[0];
      if (!hit?.uv) return;
      const { onJump: jump, place: p } = latest.current,
        at = mapPointAt(hit.uv.x, 1 - hit.uv.y, p);
      if (at) jump(at.x, at.y);
    };
    renderer.domElement.addEventListener("dblclick", onDblClick);

    scene.current = {
      texture,
      canvas,
      guides: guideGroup,
      controls,
      invalidate,
    };
    animate();
    return () => {
      scene.current = null;
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.domElement.removeEventListener("dblclick", onDblClick);
      controls.removeEventListener("change", invalidate);
      controls.dispose();
      guideGroup.traverse((o) => {
        if (o instanceof THREE.Line) o.geometry.dispose();
      });
      texture.dispose();
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      canvas.width = canvas.height = 0;
    };
  }, []);

  useEffect(() => {
    if (scene.current) scene.current.controls.autoRotate = spin;
  }, [spin]);

  // Cut lines and polar circles on the sphere.
  useEffect(() => {
    const s = scene.current;
    if (!s) return;
    for (const child of [...s.guides.children]) {
      if (child instanceof THREE.Line) child.geometry.dispose();
      s.guides.remove(child);
    }
    const cut = new THREE.LineBasicMaterial({
        color: 0xe0a458,
        transparent: true,
        opacity: 0.9,
      }),
      circle = new THREE.LineBasicMaterial({
        color: 0xd65440,
        transparent: true,
        opacity: 0.7,
      }),
      r = 1.003;
    if (guides) {
      for (let i = 0; i < globe.gores; i++) {
        const u = i / globe.gores + globe.offset / 360,
          points = [];
        for (let k = 0; k <= 96; k++) points.push(spherePoint(u, k / 96, r));
        s.guides.add(sphereLine(points, cut));
      }
      for (const lat of [
        POLE_LATITUDE,
        SQUEEZED_LATITUDE,
        -SQUEEZED_LATITUDE,
        -POLE_LATITUDE,
      ]) {
        const v = (90 - lat) / 180,
          points = [];
        for (let k = 0; k <= 128; k++) points.push(spherePoint(k / 128, v, r));
        s.guides.add(sphereLine(points, circle));
      }
    }
    s.invalidate();
    return () => {
      cut.dispose();
      circle.dispose();
    };
  }, [guides, globe.gores, globe.offset]);

  // The map on the sphere: redrawn a moment after drawing pauses.
  useEffect(() => {
    let live = true;
    const drawn = [changeKey, background, place] as const;
    const timer = setTimeout(async () => {
      const s = scene.current;
      if (!s) return;
      const map = await capture(TEXTURE_W).catch(() => null);
      if (!live || !map || scene.current !== s) return;
      const ctx = s.canvas.getContext("2d")!,
        cw = s.canvas.width,
        ch = s.canvas.height;
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, cw, ch);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(
        map,
        place.u0 * cw,
        place.v0 * ch,
        (place.u1 - place.u0) * cw,
        (place.v1 - place.v0) * ch,
      );
      map.width = map.height = 0;
      s.texture.needsUpdate = true;
      s.invalidate();
      setShown(drawn);
    }, REFRESH_DELAY);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // `capture` changes every render; `changeKey` says when the map did.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [changeKey, background, place]);

  const seamIssues = issues.filter((i) => i.kinds.includes("seam")),
    poleIssues = issues.filter((i) => !i.kinds.includes("seam"));
  const fits = needsFit(mapWidth, mapHeight);

  return (
    <aside
      className={`mm-globe-panel${large ? " large" : ""}`}
      aria-label={t("glTitle")}
    >
      <header className="mm-globe-head">
        <b>{t("glTitle")}</b>
        {updating && !failed && (
          <span className="mm-globe-updating" role="status">
            {t("glUpdating")}
          </span>
        )}
        <span className="mm-globe-head-actions">
          <button
            className={spin ? "active" : ""}
            aria-pressed={spin}
            title={t("glSpin")}
            onClick={() => setSpin((v) => !v)}
          >
            <Glyph name="redo" size={14} />
          </button>
          <button
            className={guides ? "active" : ""}
            aria-pressed={guides}
            title={t("glGuides")}
            onClick={onToggleGuides}
          >
            <Glyph name="globeCuts" size={14} />
          </button>
          <button
            title={large ? t("glSmaller") : t("glLarger")}
            onClick={() => setLarge((v) => !v)}
          >
            <Glyph name={large ? "zoomOut" : "zoomIn"} size={14} />
          </button>
          <button title={t("acUpgradeClose")} onClick={onClose}>
            <Glyph name="close" size={14} />
          </button>
        </span>
      </header>

      <div
        ref={host}
        className="mm-globe-canvas"
        role="img"
        aria-label={t("glCanvasLabel")}
        title={t("glJumpHint")}
      />
      {failed && <p className="mm-globe-note">{t("glWebgl")}</p>}

      <div className="mm-globe-settings">
        <div className="mm-globe-row">
          <span>{t("glGores")}</span>
          <div className="mm-globe-stepper">
            <button
              aria-label={t("glFewerGores")}
              disabled={globe.gores <= MIN_GORES}
              onClick={() =>
                onGlobeChange({ gores: Math.max(MIN_GORES, globe.gores - 2) })
              }
            >
              −
            </button>
            <output>{globe.gores}</output>
            <button
              aria-label={t("glMoreGores")}
              disabled={globe.gores >= MAX_GORES}
              onClick={() =>
                onGlobeChange({ gores: Math.min(MAX_GORES, globe.gores + 2) })
              }
            >
              +
            </button>
          </div>
        </div>
        <Slider
          label={t("glOffset")}
          value={globe.offset}
          defaultValue={DEFAULT_MM_GLOBE.offset}
          min={-180}
          max={180}
          step={0.5}
          format={(v) => `${Math.round(v * 10) / 10}°`}
          onChange={(v) => onGlobeChange({ offset: v }, "globe-offset")}
        />
        {fits && (
          <div className="mm-globe-row">
            <span>{t("glFit")}</span>
            <div className="mm-globe-segment" role="radiogroup">
              {(["contain", "stretch"] as const).map((f) => (
                <button
                  key={f}
                  role="radio"
                  aria-checked={globe.fit === f}
                  className={globe.fit === f ? "active" : ""}
                  onClick={() => onGlobeChange({ fit: f })}
                >
                  {t(f === "contain" ? "glFitContain" : "glFitStretch")}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="mm-globe-checks">
        {!issues.length ? (
          <p className="mm-globe-ok">
            <Glyph name="check" size={13} /> {t("glChecksOk")}
          </p>
        ) : (
          <>
            {!!seamIssues.length && (
              <p className="mm-globe-warn seam">
                {t("glChecksSeam", { count: seamIssues.length })}
              </p>
            )}
            {!!poleIssues.length && (
              <p className="mm-globe-warn pole">
                {t("glChecksPole", { count: poleIssues.length })}
              </p>
            )}
            <ul className="mm-globe-issues">
              {issues.slice(0, 8).map((i) => (
                <li key={i.id}>
                  <button
                    onClick={() => onFocusText(i.id)}
                    className={i.kinds.includes("seam") ? "seam" : "pole"}
                  >
                    <span dir="auto">{i.label}</span>
                    <small>
                      {i.kinds.includes("seam")
                        ? t("glIssueSeam")
                        : i.kinds.includes("pole")
                          ? t("glIssuePole")
                          : t("glIssueSqueezed")}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
            {suggestedOffset !== null && (
              <button
                className="secondary-button mm-globe-fix"
                onClick={() => onGlobeChange({ offset: suggestedOffset })}
              >
                {t("glFixOffset", { deg: suggestedOffset })}
              </button>
            )}
          </>
        )}
      </div>

      <button className="mm-globe-print" onClick={onPrint} disabled={printing}>
        <Glyph name="print" size={14} />
        {t("glPrint")}
      </button>
    </aside>
  );
}
