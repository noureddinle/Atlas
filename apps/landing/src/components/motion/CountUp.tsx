import { useEffect, useRef, useState } from 'react';
import { animate, useInView, useReducedMotion } from 'motion/react';

interface Props {
  /** The number to count up to. */
  value: number;
  /** Seconds the count takes. */
  duration?: number;
}

/** Counts from 0 to `value` the first time it scrolls into view. */
export default function CountUp({ value, duration = 1.1 }: Props) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '0px 0px -10% 0px' });
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(value); // server render and no-JS show the final number

  useEffect(() => {
    if (!inView || reduce || value === 0) return;
    setShown(0);
    const controls = animate(0, value, {
      duration,
      ease: [0.2, 0.7, 0.2, 1],
      onUpdate: (v) => setShown(Math.round(v)),
    });
    return () => controls.stop();
  }, [inView, reduce, value, duration]);

  return (
    <span ref={ref} className="tabular-nums">
      {shown}
    </span>
  );
}
