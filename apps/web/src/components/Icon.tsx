import {
  AppleLogo, ArrowLeft, ArrowRight, ArrowUpRight, BookmarkSimple, BookOpen,
  CaretRight, CarProfile, ChartPieSlice, Check, Clock, Compass, Cpu,
  CurrencyBtc, CurrencyEth, GearSix, GraduationCap, House, Info, Intersect,
  LockSimple, MagnifyingGlass, NotePencil, Planet, Plant, Sparkle,
  TrendDown, TrendUp, Wallet, X, type Icon as PhosphorIcon
} from '@phosphor-icons/react';

const icons = {
  home: House, explore: Compass, portfolio: Wallet, learn: BookOpen,
  arrow: ArrowRight, outward: ArrowUpRight, back: ArrowLeft, check: Check,
  lock: LockSimple, search: MagnifyingGlass, close: X, leaf: Plant, plant: Plant,
  info: Info, note: NotePencil, chevron: CaretRight, clock: Clock, settings: GearSix,
  allocation: ChartPieSlice, sparkle: Sparkle, bookmark: BookmarkSimple,
  bitcoin: CurrencyBtc, ethereum: CurrencyEth, apple: AppleLogo, nvidia: Cpu,
  tesla: CarProfile, solana: Intersect, jupiter: Planet, raydium: Sparkle,
  up: TrendUp, down: TrendDown, graduation: GraduationCap
} satisfies Record<string, PhosphorIcon>;

export type IconName = keyof typeof icons;

export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  const Component = icons[name];
  return <Component className={`icon ${className}`} size={20} weight="regular" aria-hidden="true" />;
}

export function Bird() {
  return <svg className="brand-bird" viewBox="0 0 32 32" fill="none" aria-hidden="true">
    <path d="m7 25 3-16 15 5-10 4-8 7Z" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
    <path d="m10 9 5 9M7 25l4-9m4 2 5-9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="m20 9 5 5-7-1" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
  </svg>;
}
