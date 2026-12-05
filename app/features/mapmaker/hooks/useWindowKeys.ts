"use client";
import { useEffect, useLayoutEffect, useRef } from "react";

export interface WindowKeyHandlers {
  keydown: (e: KeyboardEvent) => void;
  keyup?: (e: KeyboardEvent) => void;
  /** The window lost focus (keys held down won't report their release). */
  blur?: () => void;
}

/**
 * Window keyboard listeners that always run the latest handlers.
 *
 * The listeners are added once; each event calls the handlers from the most
 * recent render. A handler can read any state or helper of its component
 * without a dependency list to keep in step — a missing entry there meant a
 * shortcut acting on stale state — and nothing is re-subscribed as the
 * editor changes.
 */
export function useWindowKeys(handlers: WindowKeyHandlers) {
  const latest = useRef(handlers);
  useLayoutEffect(() => {
    latest.current = handlers;
  });
  useEffect(() => {
    const down = (e: KeyboardEvent) => latest.current.keydown(e),
      up = (e: KeyboardEvent) => latest.current.keyup?.(e),
      blur = () => latest.current.blur?.();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);
}
