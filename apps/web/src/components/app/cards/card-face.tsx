"use client";

// The card, built like a real object: a material (brushed graphite, fibre sand or soft-touch
// green) with grain, a bevelled edge that catches light, a faint specular streak and the Mizan
// mark pressed tone-on-tone into the surface. "Show details" flips it to its back.
// The Visa mark is the official logo from Simple Icons.
import { Snowflake } from "@/components/ui/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { siVisa } from "simple-icons";
import type { CardFinish, IssuedCard } from "@/mock/cards";
import { cn } from "@/lib/utils";
import { useMotionOk } from "../providers";

const group = (n: string) => n.replace(/(\d{4})(?=\d)/g, "$1 ");

const svg = (body: string, w = 200, h = 200) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'>${body}</svg>`)}")`;

// Fine film grain
const GRAIN = svg(
  `<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 1 0'/></filter><rect width='200' height='200' filter='url(#n)'/>`,
);
// Brushed metal: noise stretched along one axis
const BRUSHED = svg(
  `<filter id='b'><feTurbulence type='fractalNoise' baseFrequency='.003 .75' numOctaves='2' seed='7' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 1 0'/></filter><rect width='400' height='240' filter='url(#b)'/>`,
  400,
  240,
);
// Soft fibres for the sand finish
const FIBRE = svg(
  `<filter id='f'><feTurbulence type='fractalNoise' baseFrequency='.02 .35' numOctaves='3' seed='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .5  0 0 0 0 .45  0 0 0 0 .38  0 0 0 1 0'/></filter><rect width='300' height='300' filter='url(#f)'/>`,
  300,
  300,
);

type Finish = {
  base: string;
  texture?: {
    image: string;
    size: string;
    opacity: number;
    blend: React.CSSProperties["mixBlendMode"];
  };
  grain: number;
  grainBlend: React.CSSProperties["mixBlendMode"];
  ink: string;
  muted: string;
  faint: string;
  /** bevel: light at the top edge, shade at the bottom */
  bevel: string;
  emboss: { light: string; shade: string };
  shadow: string;
  visa: string;
};

export const FINISHES: Record<CardFinish, Finish> = {
  graphite: {
    base: "radial-gradient(115% 95% at 8% 0%, #46464a 0%, #2a2a2d 30%, #19191b 62%, #0e0e0f 100%)",
    texture: {
      image: BRUSHED,
      size: "400px 240px",
      opacity: 0.32,
      blend: "overlay",
    },
    grain: 0.16,
    grainBlend: "overlay",
    ink: "rgb(255 255 255 / 0.95)",
    muted: "rgb(255 255 255 / 0.58)",
    faint: "rgb(255 255 255 / 0.36)",
    bevel:
      "linear-gradient(170deg, rgb(255 255 255 / 0.32), rgb(255 255 255 / 0.06) 30%, rgb(255 255 255 / 0.02) 70%, rgb(0 0 0 / 0.5))",
    emboss: { light: "rgb(255 255 255 / 0.05)", shade: "rgb(0 0 0 / 0.32)" },
    shadow:
      "0 1px 1px rgb(0 0 0 / 0.2), 0 6px 14px -6px rgb(0 0 0 / 0.35), 0 22px 40px -18px rgb(0 0 0 / 0.5)",
    visa: "#ffffff",
  },
  sand: {
    base: "radial-gradient(125% 100% at 8% 0%, #faf7f1 0%, #eee8dc 34%, #e1d8c7 70%, #d4c9b4 100%)",
    texture: { image: FIBRE, size: "300px", opacity: 0.22, blend: "multiply" },
    grain: 0.22,
    grainBlend: "multiply",
    ink: "rgb(35 31 25 / 0.92)",
    muted: "rgb(35 31 25 / 0.55)",
    faint: "rgb(35 31 25 / 0.38)",
    bevel:
      "linear-gradient(170deg, rgb(255 255 255 / 0.95), rgb(255 255 255 / 0.2) 30%, rgb(120 100 70 / 0.08) 70%, rgb(90 72 45 / 0.32))",
    emboss: {
      light: "rgb(255 255 255 / 0.2)",
      shade: "rgb(110 90 60 / 0.09)",
    },
    shadow:
      "0 1px 1px rgb(80 64 40 / 0.14), 0 6px 14px -6px rgb(80 64 40 / 0.22), 0 22px 40px -18px rgb(80 64 40 / 0.38)",
    visa: "#1a1f71",
  },
  green: {
    base: "radial-gradient(115% 95% at 8% 0%, #33804f 0%, #22643a 30%, #174a2b 62%, #0e321c 100%)",
    grain: 0.2,
    grainBlend: "overlay",
    ink: "rgb(255 255 255 / 0.96)",
    muted: "rgb(255 255 255 / 0.62)",
    faint: "rgb(255 255 255 / 0.4)",
    bevel:
      "linear-gradient(170deg, rgb(255 255 255 / 0.36), rgb(255 255 255 / 0.07) 30%, rgb(255 255 255 / 0.02) 70%, rgb(0 0 0 / 0.42))",
    emboss: { light: "rgb(255 255 255 / 0.055)", shade: "rgb(0 20 8 / 0.3)" },
    shadow:
      "0 1px 1px rgb(8 36 18 / 0.22), 0 6px 14px -6px rgb(8 36 18 / 0.35), 0 22px 40px -18px rgb(8 36 18 / 0.55)",
    visa: "#ffffff",
  },
};

const MARK = "M9 21V11.5l7 6 7-6V21";

type CardLike = Pick<
  IssuedCard,
  | "name"
  | "last4"
  | "number"
  | "expMonth"
  | "expYear"
  | "cvc"
  | "status"
  | "type"
  | "holder"
  | "finish"
>;

export function CardFace({
  card,
  revealed,
  size = "md",
  interactive,
  className,
}: {
  card: CardLike;
  /** flips the card to its back: full number, expiry, CVC */
  revealed?: boolean;
  size?: "sm" | "md" | "lg";
  /** tilt + light that follows the pointer (for the large card) */
  interactive?: boolean;
  className?: string;
}) {
  const t = useTranslations("cards");
  const motionOk = useMotionOk();
  const tilt = React.useRef<HTMLDivElement>(null);
  const f = FINISHES[card.finish];
  const radius = size === "lg" ? 18 : size === "sm" ? 11 : 14;

  const onMove = (e: React.PointerEvent) => {
    const el = tilt.current;
    if (!el || !interactive || !motionOk) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty("--rx", `${(0.5 - y) * 8}deg`);
    el.style.setProperty("--ry", `${(x - 0.5) * 10}deg`);
    el.style.setProperty("--mx", `${x * 100}%`);
    el.style.setProperty("--my", `${y * 100}%`);
    el.style.setProperty("--sheen", "1");
  };
  const onLeave = () => {
    const el = tilt.current;
    if (!el) return;
    el.style.setProperty("--rx", "0deg");
    el.style.setProperty("--ry", "0deg");
    el.style.setProperty("--sheen", "0");
  };

  return (
    <div className={cn("[perspective:1100px]", className)}>
      <div
        ref={tilt}
        onPointerMove={onMove}
        onPointerLeave={onLeave}
        className="transition-transform duration-500 ease-out [transform:rotateX(var(--rx,0))_rotateY(var(--ry,0))] [transform-style:preserve-3d]"
      >
        <div
          dir="ltr"
          className={cn(
            "relative aspect-[1.586] w-full transition-transform ease-[cubic-bezier(0.3,0.9,0.25,1)] [transform-style:preserve-3d]",
            motionOk ? "duration-700" : "duration-0",
            card.status === "canceled" && "opacity-55 grayscale",
          )}
          style={{ transform: revealed ? "rotateY(180deg)" : undefined }}
        >
          <Surface finish={card.finish} radius={radius}>
            <Front card={card} size={size} />
            {card.status === "frozen" && <Frost label={t("frozen")} />}
            {card.status === "canceled" && (
              <Frost label={t("canceled")} canceled />
            )}
          </Surface>
          <Surface finish={card.finish} radius={radius} back>
            <Back card={card} size={size} />
          </Surface>
        </div>
      </div>
    </div>
  );
}

/** One side of the card: the material, its light and its edge. */
function Surface({
  finish,
  radius,
  back,
  children,
}: {
  finish: CardFinish;
  radius: number;
  back?: boolean;
  children: React.ReactNode;
}) {
  const f = FINISHES[finish];
  return (
    <div
      className="absolute inset-0 isolate overflow-hidden [backface-visibility:hidden]"
      style={{
        borderRadius: radius,
        background: f.base,
        boxShadow: f.shadow,
        color: f.ink,
        transform: back ? "rotateY(180deg)" : undefined,
      }}
    >
      {f.texture && (
        <span
          aria-hidden
          className="absolute inset-0"
          style={{
            backgroundImage: f.texture.image,
            backgroundSize: f.texture.size,
            opacity: f.texture.opacity,
            mixBlendMode: f.texture.blend,
          }}
        />
      )}
      <span
        aria-hidden
        className="absolute inset-0"
        style={{
          backgroundImage: GRAIN,
          backgroundSize: "200px",
          opacity: f.grain,
          mixBlendMode: f.grainBlend,
        }}
      />
      {/* specular streak */}
      <span
        aria-hidden
        className="absolute inset-0"
        style={{
          background:
            "linear-gradient(112deg, transparent 22%, rgb(255 255 255 / 0.07) 38%, rgb(255 255 255 / 0.02) 46%, transparent 58%)",
          mixBlendMode: finish === "sand" ? "soft-light" : "screen",
        }}
      />
      {/* light that follows the pointer */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: "var(--sheen, 0)",
          background:
            "radial-gradient(55% 75% at var(--mx,30%) var(--my,0%), rgb(255 255 255 / 0.18), transparent 70%)",
          mixBlendMode: finish === "sand" ? "soft-light" : "screen",
        }}
      />
      {children}
      {/* bevelled edge */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          borderRadius: radius,
          padding: 1,
          background: f.bevel,
          WebkitMask:
            "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
          WebkitMaskComposite: "xor",
          mask: "linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)",
        }}
      />
    </div>
  );
}

/** The Mizan mark pressed into the surface, bleeding off the bottom-right corner. */
function Emboss({ finish }: { finish: CardFinish }) {
  const f = FINISHES[finish];
  return (
    <svg
      aria-hidden
      viewBox="6 8 20 16"
      className="pointer-events-none absolute -bottom-[42%] -right-[15%] h-[112%]"
    >
      <path
        d={MARK}
        fill="none"
        stroke={f.emboss.shade}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        transform="translate(0.09 0.12)"
      />
      <path
        d={MARK}
        fill="none"
        stroke={f.emboss.light}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        transform="translate(-0.06 -0.08)"
      />
    </svg>
  );
}

function Wordmark({
  size,
  finish,
}: {
  size: "sm" | "md" | "lg";
  finish: CardFinish;
}) {
  const f = FINISHES[finish];
  const big = size === "lg";
  return (
    <span
      className="inline-flex items-center gap-[0.45em]"
      style={{ fontSize: big ? 16 : size === "sm" ? 10.5 : 13 }}
    >
      <svg viewBox="6 8 20 16" aria-hidden className="h-[0.95em] w-[1.2em]">
        <path
          d={MARK}
          fill="none"
          stroke={f.ink}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className="font-medium tracking-[-0.02em]">mizan</span>
    </span>
  );
}

function VisaMark({
  finish,
  size,
  label,
}: {
  finish: CardFinish;
  size: "sm" | "md" | "lg";
  label?: string;
}) {
  const f = FINISHES[finish];
  return (
    <span className="flex shrink-0 flex-col items-end gap-[3px]">
      <svg
        viewBox="0 8.12 24 7.76"
        aria-label="Visa"
        role="img"
        className={
          size === "lg"
            ? "h-[17px] w-[53px]"
            : size === "sm"
              ? "h-[9px] w-7"
              : "h-[13px] w-10"
        }
        style={{ fill: f.visa }}
      >
        <path d={siVisa.path} />
      </svg>
      {label && size !== "sm" && (
        <span
          className="font-medium uppercase tracking-[0.16em]"
          style={{ color: f.faint, fontSize: size === "lg" ? 8.5 : 7 }}
        >
          {label}
        </span>
      )}
    </span>
  );
}

function Front({ card, size }: { card: CardLike; size: "sm" | "md" | "lg" }) {
  const t = useTranslations("cards");
  const f = FINISHES[card.finish];
  const big = size === "lg";
  const small = size === "sm";
  return (
    <>
      {!small && <Emboss finish={card.finish} />}
      <div
        className={cn(
          "relative flex h-full flex-col justify-between",
          big ? "p-[22px]" : small ? "p-3" : "p-[17px]",
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <Wordmark size={size} finish={card.finish} />
          <span
            dir="auto"
            className="min-w-0 truncate text-end"
            style={{ color: f.muted, fontSize: big ? 12 : small ? 10 : 11 }}
          >
            {card.name}
          </span>
        </div>

        <div className="flex items-end justify-between gap-3">
          <div className="min-w-0">
            {!small && card.holder && (
              <p
                className="mb-1.5 truncate font-medium uppercase tracking-[0.14em]"
                style={{ color: f.muted, fontSize: big ? 10 : 8.5 }}
              >
                {card.holder}
              </p>
            )}
            <p
              className="num tracking-[0.1em]"
              style={{ fontSize: big ? 15 : small ? 11 : 13 }}
            >
              <span style={{ color: f.faint }}>••••</span> {card.last4}
            </p>
          </div>
          <VisaMark finish={card.finish} size={size} label={t("business")} />
        </div>
      </div>
    </>
  );
}

function Back({ card, size }: { card: CardLike; size: "sm" | "md" | "lg" }) {
  const t = useTranslations("cards");
  const f = FINISHES[card.finish];
  const big = size === "lg";
  const label = {
    color: f.faint,
    fontSize: big ? 9 : 8,
  } as React.CSSProperties;
  return (
    <div
      className={cn(
        "relative flex h-full flex-col justify-between",
        big ? "p-[22px]" : "p-[17px]",
      )}
    >
      <div className="flex items-center justify-between">
        <span className="font-medium uppercase tracking-[0.16em]" style={label}>
          {t(`type.${card.type}`)} · {t("business")}
        </span>
        <svg viewBox="6 8 20 16" aria-hidden className="h-3.5 w-4">
          <path
            d={MARK}
            fill="none"
            stroke={f.muted}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <div>
        <p className="font-medium uppercase tracking-[0.16em]" style={label}>
          {t("details.number")}
        </p>
        <p
          className="num mt-1 tracking-[0.08em]"
          style={{ fontSize: big ? 19 : 14 }}
        >
          {group(card.number)}
        </p>
      </div>

      <div className="flex items-end gap-6">
        <div className="min-w-0 flex-1">
          <p className="font-medium uppercase tracking-[0.16em]" style={label}>
            {t("details.holder")}
          </p>
          <p
            className="mt-0.5 truncate font-medium uppercase tracking-[0.1em]"
            style={{ fontSize: big ? 11 : 9.5 }}
          >
            {card.holder}
          </p>
        </div>
        <div>
          <p className="font-medium uppercase tracking-[0.16em]" style={label}>
            {t("details.expiry")}
          </p>
          <p className="num mt-0.5" style={{ fontSize: big ? 13 : 11 }}>
            {String(card.expMonth).padStart(2, "0")}/
            {String(card.expYear).slice(-2)}
          </p>
        </div>
        <div>
          <p className="font-medium uppercase tracking-[0.16em]" style={label}>
            CVC
          </p>
          <p className="num mt-0.5" style={{ fontSize: big ? 13 : 11 }}>
            {card.cvc}
          </p>
        </div>
      </div>
    </div>
  );
}

/** Frosted glass over a frozen or canceled card. */
function Frost({ label, canceled }: { label: string; canceled?: boolean }) {
  return (
    <div
      className="absolute inset-0 grid place-items-center backdrop-blur-[1.5px] backdrop-saturate-[0.35]"
      style={{
        background: canceled
          ? "rgb(0 0 0 / 0.25)"
          : "linear-gradient(160deg, rgb(235 245 255 / 0.3), rgb(210 228 245 / 0.12) 55%, rgb(235 245 255 / 0.26))",
      }}
    >
      {!canceled && (
        <span
          aria-hidden
          className="absolute inset-0 opacity-40 mix-blend-overlay"
          style={{ backgroundImage: GRAIN, backgroundSize: "120px" }}
        />
      )}
      <span className="relative inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-[12px] font-medium text-white shadow-sm backdrop-blur">
        {!canceled && <Snowflake className="size-3.5" />}
        {label}
      </span>
    </div>
  );
}
