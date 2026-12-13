"use client";

import type { Layout } from "@/lib/layouts";
import {
  VEHICLE_SECTION_MAP,
  unflattenGrid,
} from "@/lib/vehicle-layout-utils";

interface VehicleMiniPreviewProps {
  layout: Layout;
  className?: string;
}

/**
 * Compact top-down miniature SVG preview of a vehicle layout (shows floors, section-colored seats,
 * aisles, and front orientation) for the Settings vehicle list cards.
 */
export function VehicleMiniPreview({ layout, className }: VehicleMiniPreviewProps) {
  const floors = Object.values(layout?.floors || {}).slice(0, 2);

  if (floors.length === 0) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg border bg-muted/40 text-[10px] text-muted-foreground ${className || "w-20 h-16"}`}
      >
        Vacío
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-center gap-1.5 rounded-lg border bg-muted/30 p-1.5 shrink-0 ${className || ""}`}
      aria-hidden="true"
    >
      {floors.map((floor, fIdx) => {
        const grid = unflattenGrid(floor.grid.gridData, floor.grid.cols);
        const rows = Math.max(1, grid.length);
        const cols = Math.max(1, floor.grid.cols || 4);
        const cellW = 6;
        const cellH = 4.5;
        const gap = 1.2;
        const pad = 3;
        const w = cols * cellW + (cols - 1) * gap + pad * 2;
        const h = rows * cellH + (rows - 1) * gap + pad * 2 + 4;

        return (
          <svg
            key={fIdx}
            viewBox={`0 0 ${w} ${h}`}
            className="h-14 w-auto max-w-[44px] drop-shadow-xs"
          >
            {/* Chassis silhouette */}
            <rect
              x={0.5}
              y={0.5}
              width={w - 1}
              height={h - 1}
              rx={3.5}
              className="fill-card stroke-border"
              strokeWidth={1}
            />
            {/* Front windshield strip */}
            <rect
              x={pad}
              y={2}
              width={w - pad * 2}
              height={2.2}
              rx={1}
              className="fill-muted-foreground/35"
            />
            {/* Cells */}
            {grid.map((row, r) =>
              row.map((cell, c) => {
                if (cell.type === "empty" || cell.type === "pasillo") return null;
                const x = pad + c * (cellW + gap);
                const y = pad + 4 + r * (cellH + gap);

                if (cell.type === "seat") {
                  const secMeta = cell.section
                    ? VEHICLE_SECTION_MAP[cell.section]
                    : null;
                  return (
                    <rect
                      key={`${r}-${c}`}
                      x={x}
                      y={y}
                      width={cellW}
                      height={cellH}
                      rx={1}
                      fill={secMeta ? secMeta.hexBorder : "hsl(var(--primary))"}
                      fillOpacity={0.85}
                    />
                  );
                }

                return (
                  <rect
                    key={`${r}-${c}`}
                    x={x}
                    y={y}
                    width={cellW}
                    height={cellH}
                    rx={1}
                    className="fill-muted-foreground/40"
                  />
                );
              })
            )}
          </svg>
        );
      })}
    </div>
  );
}
