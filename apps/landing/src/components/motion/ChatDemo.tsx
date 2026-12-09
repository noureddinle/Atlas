import { motion, useReducedMotion, type Variants } from 'motion/react';

/**
 * A short, static conversation with the Atlas assistant. The messages appear one
 * after the other the first time the panel scrolls into view.
 */

const rows = [
  { label: 'Visa', amount: 'MAD 9,200.00' },
  { label: 'Mastercard', amount: 'MAD 6,140.00' },
  { label: 'CMI', amount: 'MAD 3,300.00' },
];

const list: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.35, delayChildren: 0.15 } },
};
const item: Variants = {
  hidden: { opacity: 0, y: 14 },
  show: { opacity: 1, y: 0, transition: { duration: 0.6, ease: [0.2, 0.7, 0.2, 1] } },
};

const bubble =
  'max-w-[82%] self-end rounded-[14px_14px_4px_14px] bg-tint px-[18px] py-3 text-[17px] leading-[1.4] text-ink';

export default function ChatDemo() {
  const reduce = useReducedMotion();
  return (
    <div aria-hidden="true" className="relative h-[500px] min-w-0 flex-[1_1_420px] overflow-hidden rounded-[20px] bg-tint">
      <motion.div
        data-motion
        className="sheet absolute inset-x-[clamp(16px,2.5vw,36px)] top-10 box-border flex h-[560px] flex-col gap-6 p-8"
        variants={list}
        initial={reduce ? false : 'hidden'}
        whileInView="show"
        viewport={{ once: true, amount: 0.35 }}
      >
        <motion.div variants={item} className={bubble}>
          How much did we receive by card this week?
        </motion.div>

        <motion.div variants={item} className="flex flex-col gap-3.5">
          <div className="label-sm text-cedar">Atlas</div>
          <div className="text-[19px] leading-[1.45] text-ink">
            You received <span className="font-medium">MAD 18,640.00</span> from 23 card payments this week.
          </div>
          <div className="flex flex-col text-base text-ink">
            {rows.map((row, i) => (
              <div
                key={row.label}
                className={`flex justify-between gap-4 border-t border-dashed border-dash py-3 ${i === rows.length - 1 ? 'border-b' : ''}`}
              >
                <span>{row.label}</span>
                <span className="whitespace-nowrap tabular-nums">{row.amount}</span>
              </div>
            ))}
          </div>
        </motion.div>

        <motion.div variants={item} className={bubble}>
          And compared with last week?
        </motion.div>
      </motion.div>
      <div className="panel-fade" />
    </div>
  );
}
