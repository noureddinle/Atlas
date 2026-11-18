// The empty-state illustrations. Each one is a small scene of slabs (see iso.tsx):
// a few pieces resting on the floor (reflected) and one floating piece that tells the story.
import { IsoScene, type Mark, type SceneSpec } from "./iso";

const plate = (z: number) => ({ w: 56, h: 56, t: 5, r: 8, at: [0, 0, z] as [number, number, number] });

const grid = (n: number, size: number, seed: number): Mark[] => {
  // deterministic QR-like pattern, leaving the three finder corners empty
  const marks: Mark[] = [];
  const cell = size / n;
  let s = seed;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const corner = (i < 3 && j < 3) || (i < 3 && j >= n - 3) || (i >= n - 3 && j < 3);
      s = (s * 9301 + 49297) % 233280;
      if (!corner && s / 233280 > 0.52)
        marks.push({ kind: "rect", x: -size / 2 + cell * (i + 0.5), y: -size / 2 + cell * (j + 0.5), w: cell * 0.78, h: cell * 0.78, r: 0.4, fill: true });
    }
  const finder = (cx: number, cy: number): Mark[] => [
    { kind: "rect", x: cx, y: cy, w: cell * 3, h: cell * 3, r: 1.2 },
    { kind: "rect", x: cx, y: cy, w: cell * 1.2, h: cell * 1.2, r: 0.5, fill: true },
  ];
  const o = -size / 2 + cell * 1.5;
  return [...marks, ...finder(o, o), ...finder(-o, o), ...finder(o, -o)];
};

export const SCENES = {
  /** Generic: stacked plates and a floating lid. Used for "coming soon" and empty lists. */
  stack: {
    ground: [plate(0), plate(7)],
    float: [{ w: 56, h: 56, t: 5, r: 8, at: [-16, -24, 64], rx: -16, ry: 24 }],
  },

  /** Payments: a stack of cards, one lifted with a chip and number. */
  cards: {
    ground: [
      { w: 72, h: 46, t: 3, r: 6, at: [0, 0, 0] },
      { w: 72, h: 46, t: 3, r: 6, at: [0, 0, 5] },
      { w: 72, h: 46, t: 3, r: 6, at: [0, 0, 10] },
    ],
    float: [
      {
        w: 72,
        h: 46,
        t: 3,
        r: 6,
        at: [-14, -22, 62],
        rx: -14,
        ry: 22,
        marks: [
          { kind: "rect", x: -22, y: -6, w: 12, h: 9, r: 2 },
          { kind: "line", pts: [[-28, 10], [4, 10]] },
          { kind: "line", pts: [[12, 10], [26, 10]] },
        ],
      },
    ],
  },

  /** Balances: a stack of coins and one in the air. */
  coins: {
    ground: [
      { w: 46, h: 46, t: 5, r: 23, at: [0, 0, 0] },
      { w: 46, h: 46, t: 5, r: 23, at: [1, -1, 6.5] },
      { w: 46, h: 46, t: 5, r: 23, at: [-1, 1, 13] },
      { w: 46, h: 46, t: 5, r: 23, at: [0, 0, 19.5] },
    ],
    float: [
      { w: 46, h: 46, t: 5, r: 23, at: [-8, -14, 66], rx: -6, ry: 12, marks: [{ kind: "circle", x: 0, y: 0, r: 15 }] },
    ],
  },

  /** Search with no results: a plate and a floating lens. */
  search: {
    ground: [plate(0)],
    float: [
      {
        w: 40,
        h: 40,
        t: 5,
        r: 20,
        at: [-8, -14, 46],
        rx: -6,
        ry: 12,
        marks: [{ kind: "circle", x: 0, y: 0, r: 13 }],
      },
    ],
  },

  /** Payment links: two chain links over a plate. */
  links: {
    ground: [plate(0), plate(7)],
    float: [
      { w: 44, h: 18, t: 4, r: 9, at: [-18, -6, 50], rx: -12, ry: 16, marks: [{ kind: "rect", x: 0, y: 0, w: 30, h: 5, r: 2.5 }] },
      { w: 44, h: 18, t: 4, r: 9, at: [2, -26, 58], rx: -12, ry: 16, marks: [{ kind: "rect", x: 0, y: 0, w: 30, h: 5, r: 2.5 }] },
    ],
  },

  /** Customers: two floating discs, like avatars, over a plate. */
  people: {
    ground: [plate(0), plate(7)],
    float: [
      { w: 30, h: 30, t: 4, r: 15, at: [-20, -2, 48], rx: -6, ry: 10, marks: [{ kind: "circle", x: 0, y: -4, r: 5 }, { kind: "line", pts: [[-8, 8], [-4, 5], [4, 5], [8, 8]] }] },
      { w: 30, h: 30, t: 4, r: 15, at: [4, -24, 58], rx: -6, ry: 10, marks: [{ kind: "circle", x: 0, y: -4, r: 5 }, { kind: "line", pts: [[-8, 8], [-4, 5], [4, 5], [8, 8]] }] },
    ],
  },

  /** Invoices: sheets of paper, one lifted with lines of text. */
  paper: {
    ground: [
      { w: 46, h: 62, t: 1.5, r: 3, at: [0, 0, 0] },
      { w: 46, h: 62, t: 1.5, r: 3, at: [2, -2, 4] },
      { w: 46, h: 62, t: 1.5, r: 3, at: [0, 0, 8] },
    ],
    float: [
      {
        w: 46,
        h: 62,
        t: 1.5,
        r: 3,
        at: [-14, -22, 58],
        rx: -14,
        ry: 22,
        marks: [
          { kind: "line", pts: [[-15, -20], [5, -20]] },
          { kind: "line", pts: [[-15, -12], [15, -12]] },
          { kind: "line", pts: [[-15, -5], [10, -5]] },
          { kind: "line", pts: [[-15, 2], [13, 2]] },
          { kind: "rect", x: 9, y: 18, w: 14, h: 7, r: 2, fill: true },
        ],
      },
    ],
  },

  /** QR codes: a printed code floating over a plate. */
  qr: {
    ground: [plate(0)],
    float: [{ w: 48, h: 48, t: 4, r: 6, at: [-12, -20, 54], rx: -14, ry: 22, marks: grid(9, 34, 11) }],
  },

  /** Developers: a plate with code brackets. */
  code: {
    ground: [plate(0), plate(7)],
    float: [
      {
        w: 56,
        h: 56,
        t: 5,
        r: 8,
        at: [-16, -24, 64],
        rx: -16,
        ry: 24,
        marks: [
          { kind: "line", pts: [[-6, -14], [-16, 0], [-6, 14]] },
          { kind: "line", pts: [[6, -14], [16, 0], [6, 14]] },
          { kind: "line", pts: [[3, -12], [-3, 12]] },
        ],
      },
    ],
  },

  /** Checkout: a page with a pay button. */
  checkout: {
    ground: [{ w: 50, h: 66, t: 5, r: 7, at: [0, 0, 0] }],
    float: [
      {
        w: 50,
        h: 66,
        t: 4,
        r: 7,
        at: [-14, -22, 56],
        rx: -14,
        ry: 22,
        marks: [
          { kind: "line", pts: [[-14, -20], [6, -20]] },
          { kind: "rect", x: 0, y: -4, w: 32, h: 9, r: 2 },
          { kind: "rect", x: 0, y: 10, w: 32, h: 9, r: 2 },
          { kind: "rect", x: 0, y: 24, w: 32, h: 9, r: 2.5, fill: true },
        ],
      },
    ],
  },

  /** Subscriptions: plates in a cycle. */
  cycle: {
    ground: [
      { w: 30, h: 30, t: 5, r: 7, at: [-22, 0, 0] },
      { w: 30, h: 30, t: 5, r: 7, at: [16, -14, 0] },
      { w: 30, h: 30, t: 5, r: 7, at: [10, 24, 0] },
    ],
    float: [{ w: 30, h: 30, t: 5, r: 7, at: [-8, -10, 50], rx: -14, ry: 22, marks: [{ kind: "circle", x: 0, y: 0, r: 7 }] }],
  },
} satisfies Record<string, SceneSpec>;

export type IllustrationName = keyof typeof SCENES;

export function Illustration({ name, className, label }: { name: IllustrationName; className?: string; label?: string }) {
  return <IsoScene scene={SCENES[name] as SceneSpec} className={className} label={label} />;
}
