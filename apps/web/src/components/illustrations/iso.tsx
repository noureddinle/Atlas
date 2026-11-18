// Isometric line illustrations for empty states.
// Everything is computed from simple 3D slabs (rounded boxes), projected to isometric 2D, so all
// illustrations share one visual language: thin ink lines, paper-white faces, a soft mirrored
// reflection, and one floating piece. Colours come from CSS tokens, so dark mode just works.
import * as React from "react";

type V2 = [number, number];
type V3 = [number, number, number];

const C30 = Math.cos(Math.PI / 6);
const rad = (d: number) => (d * Math.PI) / 180;

function project([x, y, z]: V3): V2 {
  return [(x - y) * C30, (x + y) * 0.5 - z];
}

function rotate([x, y, z]: V3, rx = 0, ry = 0, rz = 0): V3 {
  // Z (spin) → X → Y (tilts), in degrees
  let c = Math.cos(rad(rz)),
    s = Math.sin(rad(rz));
  [x, y] = [x * c - y * s, x * s + y * c];
  c = Math.cos(rad(rx));
  s = Math.sin(rad(rx));
  [y, z] = [y * c - z * s, y * s + z * c];
  c = Math.cos(rad(ry));
  s = Math.sin(rad(ry));
  [x, z] = [x * c + z * s, -x * s + z * c];
  return [x, y, z];
}

/** Points around a rounded rectangle centred on 0,0 (w along x, h along y). */
function roundedRect(w: number, h: number, r: number, steps = 10): V2[] {
  r = Math.min(r, w / 2, h / 2);
  const pts: V2[] = [];
  const corners: [number, number, number][] = [
    [w / 2 - r, h / 2 - r, 0],
    [-w / 2 + r, h / 2 - r, 90],
    [-w / 2 + r, -h / 2 + r, 180],
    [w / 2 - r, -h / 2 + r, 270],
  ];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= steps; i++) {
      const a = rad(a0 + (90 * i) / steps);
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }
  return pts;
}

function hull(points: V2[]): V2[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: V2, a: V2, b: V2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: V2[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: V2[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

const d = (pts: V2[], close = true) =>
  pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join("") + (close ? "Z" : "");

export interface Pose {
  /** position of the slab's bottom centre */
  at?: V3;
  rx?: number;
  ry?: number;
  rz?: number;
}

export interface SlabSpec extends Pose {
  w: number;
  h: number;
  /** thickness */
  t?: number;
  /** corner radius (use w/2 for a disc) */
  r?: number;
  /** marks drawn on the top face, in face coordinates (centre 0,0) */
  marks?: Mark[];
}

export type Mark =
  | { kind: "line"; pts: V2[]; dash?: string }
  | { kind: "rect"; x: number; y: number; w: number; h: number; r?: number; fill?: boolean }
  | { kind: "circle"; x: number; y: number; r: number; fill?: boolean };

interface Built {
  silhouette: string;
  top: string;
  marks: { d: string; fill?: boolean; dash?: string }[];
  points: V2[];
}

function build(s: SlabSpec): Built {
  const { w, h, t = 6, r = Math.min(w, h) * 0.14, at = [0, 0, 0], rx = 0, ry = 0, rz = 0 } = s;
  const place = (p: V2, z: number): V2 => {
    const q = rotate([p[0], p[1], z], rx, ry, rz);
    return project([q[0] + at[0], q[1] + at[1], q[2] + at[2]]);
  };
  const ring = roundedRect(w, h, r);
  const top = ring.map((p) => place(p, t));
  const bottom = ring.map((p) => place(p, 0));
  const all = top.concat(bottom);

  const marks = (s.marks ?? []).map((m) => {
    if (m.kind === "line") return { d: d(m.pts.map((p) => place(p, t)), false), dash: m.dash };
    if (m.kind === "rect") {
      const pts = roundedRect(m.w, m.h, m.r ?? 0.6, 4).map(([x, y]) => place([x + m.x, y + m.y], t));
      return { d: d(pts), fill: m.fill };
    }
    const pts = roundedRect(m.r * 2, m.r * 2, m.r, 12).map(([x, y]) => place([x + m.x, y + m.y], t));
    return { d: d(pts), fill: m.fill };
  });

  return { silhouette: d(hull(all)), top: d(top), marks, points: all };
}

function SlabShape({ b }: { b: Built }) {
  return (
    <g>
      <path d={b.silhouette} className="iso-face" />
      <path d={b.top} className="iso-face" />
      {b.marks.map((m, i) => (
        <path key={i} d={m.d} className={m.fill ? "iso-ink" : "iso-line"} strokeDasharray={m.dash} />
      ))}
    </g>
  );
}

export interface SceneSpec {
  /** pieces resting on the ground: they get a reflection */
  ground: SlabSpec[];
  /** floating pieces: they bob gently and are not reflected */
  float?: SlabSpec[];
}

/** Renders a scene. Pieces are drawn in the order given (put the farthest first). */
export function IsoScene({ scene, className, label }: { scene: SceneSpec; className?: string; label?: string }) {
  const id = React.useId().replace(/:/g, "");
  const ground = scene.ground.map(build);
  const float = (scene.float ?? []).map(build);
  const pts = [...ground, ...float].flatMap((b) => b.points);
  const groundBottom = Math.max(...ground.flatMap((b) => b.points.map((p) => p[1])));
  const groundTop = Math.min(...ground.flatMap((b) => b.points.map((p) => p[1])));
  const reflectH = Math.max(14, (groundBottom - groundTop) * 0.6);

  const minX = Math.min(...pts.map((p) => p[0])) - 6;
  const maxX = Math.max(...pts.map((p) => p[0])) + 6;
  const minY = Math.min(...pts.map((p) => p[1])) - 8;
  const maxY = groundBottom + reflectH + 4;

  return (
    <svg
      viewBox={`${minX.toFixed(1)} ${minY.toFixed(1)} ${(maxX - minX).toFixed(1)} ${(maxY - minY).toFixed(1)}`}
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      fill="none"
    >
      <defs>
        <linearGradient id={`${id}-fade`} x1="0" y1={groundBottom} x2="0" y2={groundBottom + reflectH} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity="0.3" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id={`${id}-mask`} maskUnits="userSpaceOnUse" x={minX} y={groundBottom} width={maxX - minX} height={reflectH + 4}>
          <rect x={minX} y={groundBottom} width={maxX - minX} height={reflectH + 4} fill={`url(#${id}-fade)`} />
        </mask>
      </defs>

      {/* Reflection: the ground pieces mirrored under the floor line, fading out */}
      <g mask={`url(#${id}-mask)`}>
        <g transform={`translate(0 ${(groundBottom * 2 + 3).toFixed(2)}) scale(1 -1)`}>
          {ground.map((b, i) => (
            <SlabShape key={i} b={b} />
          ))}
        </g>
      </g>

      {ground.map((b, i) => (
        <SlabShape key={i} b={b} />
      ))}
      {float.length > 0 && (
        <g className="iso-float">
          {float.map((b, i) => (
            <SlabShape key={i} b={b} />
          ))}
        </g>
      )}
    </svg>
  );
}
