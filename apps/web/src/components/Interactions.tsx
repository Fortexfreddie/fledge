'use client';

import { memo, useRef, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion, useInView, useMotionValue, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import { Link } from 'react-router';

const spring = { type: 'spring' as const, stiffness: 280, damping: 28 };
const MotionLink = motion.create(Link);

export function ActiveNavigation({ active }: { active: boolean }) {
  const reducedMotion = useReducedMotion();
  return active ? <motion.span className="active-nav-background" layoutId="active-navigation" transition={reducedMotion ? { duration: 0 } : spring} /> : null;
}

export function TactileLink({ to, className, children }: { to: string; className: string; children: ReactNode }) {
  const reducedMotion = useReducedMotion();
  const horizontal = useMotionValue(0);
  const vertical = useMotionValue(0);
  const translatedX = useSpring(useTransform(horizontal, value => value * 0.055), spring);
  const translatedY = useSpring(useTransform(vertical, value => value * 0.055), spring);

  return <MotionLink to={to} className={className}
    style={reducedMotion ? undefined : { x: translatedX, y: translatedY }}
    whileTap={reducedMotion ? undefined : { scale: 0.96 }}
    onPointerMove={event => {
      if (reducedMotion || event.pointerType !== 'mouse') return;
      const bounds = event.currentTarget.getBoundingClientRect();
      horizontal.set(event.clientX - bounds.x - bounds.width / 2);
      vertical.set(event.clientY - bounds.y - bounds.height / 2);
    }}
    onPointerLeave={() => { horizontal.set(0); vertical.set(0); }}
    onBlur={() => { horizontal.set(0); vertical.set(0); }}
  >{children}</MotionLink>;
}

export const LearningIllustration = memo(function LearningIllustration() {
  const illustration = useRef<HTMLDivElement>(null);
  const inView = useInView(illustration);
  const reducedMotion = useReducedMotion();

  return <div className="learning-illustration" ref={illustration} aria-hidden="true">
    <svg viewBox="0 0 176 150" fill="none">
      <circle cx="100" cy="76" r="58" stroke="currentColor" strokeOpacity="0.12" strokeDasharray="3 6" />
      <rect x="50" y="25" width="78" height="105" rx="12" transform="rotate(12 50 25)" fill="currentColor" fillOpacity="0.1" />
      <rect x="38" y="21" width="84" height="108" rx="12" transform="rotate(-8 38 21)" fill="white" stroke="currentColor" strokeOpacity="0.14" />
      <path d="m54 48 37-5m-35 15 25-3m-23 54 37-5" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" strokeLinecap="round" />
      <path d="m76 94-1-16m0 5c-10 0-15-5-15-12 10 0 15 4 15 12Zm0-6c0-9 5-14 14-15 0 9-5 14-14 15Z" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <motion.g animate={inView && !reducedMotion ? { y: [0, -5, 0], rotate: [0, 4, 0] } : { y: 0, rotate: 0 }} transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }} style={{ transformOrigin: '134px 43px' } as CSSProperties}>
        <path d="m117 47 7-23 29 9-20 6-16 8Z" fill="currentColor" />
        <path d="m124 24 9 15-16 8m16-8 7-11" stroke="#e7f0e8" strokeWidth="1.8" strokeLinejoin="round" />
      </motion.g>
      <path d="M130 100v8m-4-4h8M27 74v6m-3-3h6" stroke="currentColor" strokeOpacity="0.35" strokeWidth="2" strokeLinecap="round" />
    </svg>
  </div>;
});

export function AssetListMotion({ items }: { items: { id: string; content: ReactNode }[] }) {
  const reducedMotion = useReducedMotion();
  return <motion.div className="asset-list catalog-list" layout={reducedMotion ? false : 'position'}>
    <AnimatePresence initial={false} mode="popLayout">{items.map(item =>
      <motion.div key={item.id} layout={reducedMotion ? false : 'position'} initial={false} exit={{ opacity: reducedMotion ? 1 : 0, y: reducedMotion ? 0 : -4, transition: { duration: reducedMotion ? 0 : 0.14 } }} transition={reducedMotion ? { duration: 0 } : spring}>{item.content}</motion.div>
    )}</AnimatePresence>
  </motion.div>;
}
