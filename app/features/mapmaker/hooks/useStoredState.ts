"use client";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";

/**
 * State kept on this device: read once with `load`, written with `save` a
 * moment after it stops changing (a slider dragged across its range is
 * written once). Each tool's settings use it, so how a tool's settings are
 * kept is said where they are declared.
 */
export function useStoredState<T>(
  load: () => T,
  save: (value: T) => void,
  delay = 400,
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(load);
  useEffect(() => {
    if (delay <= 0) {
      save(value);
      return;
    }
    const timer = setTimeout(() => save(value), delay);
    return () => clearTimeout(timer);
    // `save` is a module function; only a new value is written.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, delay]);
  return [value, setValue];
}
