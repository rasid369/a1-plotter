"use client";

import { useT } from "@/lib/i18n";
import { MAX_SURFACE_HEIGHT, parseSurfaceHeight } from "@/lib/plotter/surface-height";
import { StudioNumberField } from "./inspector-card";

export function SurfaceHeightField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: number;
  onChange: (height: number) => void;
}) {
  const t = useT();
  return (
    <div className="flex flex-col gap-1.5">
      <StudioNumberField
        id={id}
        label={t("Object thickness")}
        hint={t(
          "Height of the surface you draw on, measured from the plate. Use it for thick objects such as a book or box. The bed photo stays on the plate. The drawing preview and AR overlay follow this surface. G-code does not change.",
        )}
        prefix="Z"
        suffix="mm"
        value={value}
        min={0}
        max={MAX_SURFACE_HEIGHT}
        step={0.5}
        digits={1}
        scrubTitle={t("Drag horizontally to adjust")}
        onCommit={(v) => onChange(parseSurfaceHeight(v))}
      />
      <input
        type="range"
        aria-label={t("Adjust object thickness")}
        min={0}
        max={MAX_SURFACE_HEIGHT}
        step={0.5}
        value={value}
        onChange={(e) => onChange(parseSurfaceHeight(Number(e.target.value)))}
        className="w-full accent-[var(--editor-accent)]"
      />
    </div>
  );
}
