import { useRef, type ReactNode } from 'react';
import { motion, useReducedMotion, useScroll, useTransform, type MotionValue } from 'motion/react';

/**
 * The three account-opening sheets. As the stage scrolls into view, each sheet
 * rises into place one after the other. Static (no interaction): it is a picture
 * of the product, not a working form.
 */

function Field({
  label,
  value,
  mono = false,
  className = '',
}: {
  label: string;
  value?: string;
  mono?: boolean;
  className?: string;
}) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <div className="label-sm text-faint">{label}</div>
      <div className={`field ${mono ? 'tabular-nums tracking-[0.02em]' : ''}`}>{value}</div>
    </div>
  );
}

function Progress({ done }: { done: number }) {
  return (
    <div className="mb-1.5 flex gap-1.5">
      {[1, 2, 3].map((n) => (
        <span key={n} className={`h-1 w-16 rounded-sm ${n <= done ? 'bg-cedar' : 'bg-line'}`} />
      ))}
    </div>
  );
}

function Sheet({
  step,
  title,
  offset,
  progress,
  range,
  reduce,
  children,
}: {
  step: number;
  title: string;
  offset: string;
  progress: MotionValue<number>;
  range: [number, number];
  reduce: boolean;
  children: ReactNode;
}) {
  const y = useTransform(progress, range, [70, 0], { clamp: true });
  const opacity = useTransform(progress, range, [0, 1], { clamp: true });
  return (
    <motion.div
      data-motion
      className={`sheet box-border flex h-[460px] min-w-[300px] flex-1 flex-col gap-4 p-7 ${offset}`}
      style={reduce ? undefined : { y, opacity }}
    >
      <div className="flex flex-col gap-1.5">
        <div className="label-sm text-faint">Step {step} of 3</div>
        <div className="text-[22px] font-[520] leading-tight tracking-[-0.015em] text-ink">{title}</div>
      </div>
      <Progress done={step} />
      {children}
    </motion.div>
  );
}

export default function StepsStage() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.95', 'start 0.3'] });

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="relative box-border flex h-[440px] items-start gap-6 overflow-hidden rounded-[20px] bg-tint px-[clamp(16px,2.5vw,36px)]"
    >
      <Sheet step={1} title="Company details" offset="mt-11" progress={scrollYProgress} range={[0, 0.45]} reduce={reduce}>
        <Field label="Company name" value="Nour Design SARL" />
        <Field label="ICE" value="002 918 447 000 051" mono />
        <div className="flex gap-2.5">
          <Field label="Legal form" value="SARL" className="min-w-0 flex-1" />
          <Field label="City" value="Casablanca" className="min-w-0 flex-1" />
        </div>
      </Sheet>

      <Sheet step={2} title="Identity check" offset="mt-[60px]" progress={scrollYProgress} range={[0.25, 0.7]} reduce={reduce}>
        <div className="flex items-center gap-2.5 whitespace-nowrap text-base font-medium text-cedar">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="10" cy="10" r="8" />
            <path d="M6.5 10.2l2.4 2.4 4.6-5" />
          </svg>
          Identity confirmed
        </div>
        <Field label="Legal representative" value="Salma Bennani" />
        <Field label="Role" value="Manager (gérante)" />
      </Sheet>

      <Sheet step={3} title="Your account is ready" offset="mt-[76px]" progress={scrollYProgress} range={[0.5, 1]} reduce={reduce}>
        <div className="flex items-center gap-2.5 whitespace-nowrap text-base font-medium text-cedar">
          <span className="size-2 rounded-full bg-cedar" />
          Account active
        </div>
        <Field label="Your RIB" value="••• ••• •••••••••••• 4417 ••" mono />
        <div className="flex flex-col gap-1.5">
          <div className="label-sm text-faint">Available balance</div>
          <div className="amount text-[30px]">MAD 0.00</div>
        </div>
      </Sheet>

      <div className="panel-fade" />
    </div>
  );
}
