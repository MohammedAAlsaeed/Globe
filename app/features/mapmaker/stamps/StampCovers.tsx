"use client";
/**
 * Makes the preview under the pointer pass behind the stamps it will be
 * placed behind: their shapes are cut out of it, so they show through. It
 * must be drawn right after the preview, on the same canvas.
 */
import { useImperativeHandle, useState, type Ref } from "react";
import { Group } from "react-konva";
import type { MMStamp } from "../types";
import { StampNode } from "./StampNode";

export interface StampCoversHandle {
  show: (stamps: MMStamp[]) => void;
}

export function StampCovers({
  ref,
  W,
  H,
}: {
  ref: Ref<StampCoversHandle>;
  W: number;
  H: number;
}) {
  const [stamps, setStamps] = useState<MMStamp[]>([]);
  useImperativeHandle(
    ref,
    () => ({
      show: (next) =>
        setStamps((cur) =>
          cur.length === next.length && cur.every((o, i) => o === next[i])
            ? cur
            : next,
        ),
    }),
    [],
  );
  return (
    <Group name="stampCovers" listening={false}>
      {stamps
        .filter((o) => o.clip !== "erase")
        .map((o) => (
          <StampNode
            key={o.id}
            o={o}
            W={W}
            H={H}
            shadow={null}
            op="destination-out"
          />
        ))}
    </Group>
  );
}
