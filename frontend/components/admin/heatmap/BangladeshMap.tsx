"use client";

import { useMemo, useRef, useState } from "react";
import { geoMercator, geoPath, type GeoPermissibleObjects } from "d3-geo";

export type GeoFeature = {
  type: "Feature";
  properties: { district?: string; division: string; bn?: string };
  geometry: GeoPermissibleObjects;
};
export type GeoCollection = { type: "FeatureCollection"; features: GeoFeature[]; attribution?: string };

// Sequential single-hue blue ramp for application density, from the theme
// (theme/tokens.ts: light themes go light->dark, dark themes dark->light so
// "more" always stands out from the surface). No applications = neutral grey.
export const DENSITY_COLORS = [1, 2, 3, 4, 5, 6, 7].map((n) => `var(--map-${n})`);
export const ZERO_COLOR = "var(--map-zero)";

/** Class breaks for counts up to `max`: one class per value when small, roughly logarithmic when large. */
export function densityBreaks(max: number) {
  if (max <= 0) return [];
  if (max <= DENSITY_COLORS.length) return Array.from({ length: max }, (_, i) => i + 1);
  const classes = DENSITY_COLORS.length;
  const breaks = new Set<number>([1]);
  for (let k = 1; k < classes; k++) breaks.add(Math.max(1, Math.round(Math.pow(max, k / (classes - 1)))));
  return [...breaks].sort((a, b) => a - b);
}

export function densityColor(count: number, breaks: number[]) {
  if (!count) return ZERO_COLOR;
  let index = 0;
  for (let i = 0; i < breaks.length; i++) if (count >= breaks[i]) index = i;
  // Spread the classes over the ramp so the darkest blue is the busiest district.
  const step = breaks.length > 1 ? Math.round((index * (DENSITY_COLORS.length - 1)) / (breaks.length - 1)) : DENSITY_COLORS.length - 1;
  return DENSITY_COLORS[step];
}

const WIDTH = 600;
const HEIGHT = 720;

type Hover = { district: string; division: string; bn?: string; count: number; x: number; y: number };

/**
 * Bangladesh districts shaded by application count, with division borders.
 * Hover (or focus) shows the numbers; click, tap or Enter selects a district.
 */
export default function BangladeshMap({
  districts,
  divisions,
  counts,
  located,
  selected,
  onSelect,
}: {
  districts: GeoCollection;
  divisions: GeoCollection;
  counts: Record<string, number>;
  located: number;
  selected: string | null;
  onSelect: (district: string) => void;
}) {
  const wrapper = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<Hover | null>(null);

  const path = useMemo(() => {
    const projection = geoMercator().fitExtent(
      [
        [8, 8],
        [WIDTH - 8, HEIGHT - 8],
      ],
      districts as unknown as GeoPermissibleObjects,
    );
    return geoPath(projection);
  }, [districts]);

  const shapes = useMemo(
    () => districts.features.map((f) => ({ feature: f, d: path(f.geometry) ?? "" })),
    [districts, path],
  );
  const divisionShapes = useMemo(() => divisions.features.map((f) => path(f.geometry) ?? ""), [divisions, path]);

  const max = Math.max(0, ...Object.values(counts));
  const breaks = useMemo(() => densityBreaks(max), [max]);

  function show(feature: GeoFeature, clientX: number, clientY: number) {
    const box = wrapper.current?.getBoundingClientRect();
    const name = feature.properties.district!;
    setHover({
      district: name,
      division: feature.properties.division,
      bn: feature.properties.bn,
      count: counts[name] ?? 0,
      x: box ? clientX - box.left : 0,
      y: box ? clientY - box.top : 0,
    });
  }

  const legend = [
    { color: ZERO_COLOR, label: "0" },
    ...breaks.map((b, i) => {
      const next = breaks[i + 1];
      const label = next === undefined ? (b === max ? `${b}` : `${b}–${max}`) : next - 1 === b ? `${b}` : `${b}–${next - 1}`;
      return { color: densityColor(b, breaks), label };
    }),
  ];

  return (
    <div>
      <div ref={wrapper} className="relative" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group" aria-label="Map of Bangladesh districts shaded by number of applications" className="h-auto w-full touch-manipulation">
          <g>
            {shapes.map(({ feature, d }) => {
              const name = feature.properties.district!;
              const count = counts[name] ?? 0;
              const isSelected = selected === name;
              return (
                <path
                  key={name}
                  d={d}
                  style={{ fill: densityColor(count, breaks), stroke: "var(--map-border)" }}
                  strokeWidth={0.8}
                  tabIndex={0}
                  role="button"
                  aria-pressed={isSelected}
                  aria-label={`${name}, ${feature.properties.division} division: ${count} application${count === 1 ? "" : "s"}`}
                  className="cursor-pointer outline-none transition-[filter] hover:brightness-95 focus-visible:brightness-90"
                  onMouseMove={(e) => show(feature, e.clientX, e.clientY)}
                  onFocus={(e) => {
                    const r = (e.target as SVGPathElement).getBoundingClientRect();
                    show(feature, r.left + r.width / 2, r.top + r.height / 2);
                  }}
                  onBlur={() => setHover(null)}
                  onClick={(e) => {
                    show(feature, e.clientX, e.clientY);
                    onSelect(name);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(name);
                    }
                  }}
                />
              );
            })}
          </g>
          {/* Division borders above the districts. */}
          <g pointerEvents="none" fill="none" style={{ stroke: "var(--map-division)" }} strokeWidth={1.6} strokeLinejoin="round">
            {divisionShapes.map((d, i) => (
              <path key={i} d={d} />
            ))}
          </g>
          {/* Selected district outline on top. */}
          {selected && (
            <path
              d={shapes.find((s) => s.feature.properties.district === selected)?.d}
              fill="none"
              style={{ stroke: "rgb(var(--tx-slate-900))" }}
              strokeWidth={2.5}
              pointerEvents="none"
            />
          )}
        </svg>

        {hover && (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 min-w-[170px] -translate-x-1/2 -translate-y-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
            style={{ left: hover.x, top: Math.max(hover.y - 12, 0) }}
          >
            <p className="text-sm font-bold text-slate-900">
              {hover.district} {hover.bn && <span className="font-normal text-slate-500">· {hover.bn}</span>}
            </p>
            <p className="text-slate-500">{hover.division} division</p>
            <p className="mt-1 text-slate-800">
              <strong className="text-base tabular-nums">{hover.count.toLocaleString()}</strong> application{hover.count === 1 ? "" : "s"}
              {located > 0 && hover.count > 0 && <span className="text-slate-500"> · {((hover.count / located) * 100).toFixed(1)}%</span>}
            </p>
            <p className="mt-1 text-[11px] text-slate-400">Click to see applicants</p>
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-600" aria-label="Legend: applications per district">
        <span className="font-semibold text-slate-700">Applications</span>
        {legend.map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1.5">
            <span className="h-3 w-5 rounded-sm border border-slate-200" style={{ background: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
    </div>
  );
}
