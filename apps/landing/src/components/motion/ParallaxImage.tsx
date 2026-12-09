import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';

interface Props {
  src: string;
  alt: string;
  /** Classes for the <img> itself (positioning and crop). */
  imgClassName?: string;
}

/**
 * Background photo that drifts and scales slightly as its section scrolls away.
 * Falls back to a still image when the visitor prefers reduced motion.
 */
export default function ParallaxImage({ src, alt, imgClassName = '' }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], ['0%', '10%']);
  const scale = useTransform(scrollYProgress, [0, 1], [1, 1.08]);

  return (
    <div ref={ref} className="absolute inset-0">
      <motion.div
        className="absolute inset-0 origin-bottom"
        style={reduce ? undefined : { y, scale }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 1.2, ease: [0.2, 0.7, 0.2, 1] }}
      >
        <img src={src} alt={alt} className={imgClassName} decoding="async" fetchPriority="high" />
      </motion.div>
    </div>
  );
}
