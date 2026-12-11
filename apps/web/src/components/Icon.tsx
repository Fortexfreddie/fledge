import {
  ArrowClockwise,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  Briefcase,
  CaretRight,
  ChartLineUp,
  Check,
  Clock,
  Fire,
  House,
  Info,
  Lightning,
  LockSimple,
  MagnifyingGlass,
  NotePencil,
  PencilSimple,
  Plus,
  Question,
  Sparkle,
  Trash,
  WarningCircle,
  X,
  type Icon as PhosphorIcon
} from '@phosphor-icons/react';

const icons = {
  home: House,
  markets: ChartLineUp,
  portfolio: Briefcase,
  learn: BookOpen,
  flame: Fire,
  bolt: Lightning,
  arrow: ArrowRight,
  back: ArrowLeft,
  outward: ArrowUpRight,
  refresh: ArrowClockwise,
  lock: LockSimple,
  pencil: PencilSimple,
  note: NotePencil,
  help: Question,
  check: Check,
  close: X,
  search: MagnifyingGlass,
  info: Info,
  clock: Clock,
  trash: Trash,
  plus: Plus,
  caret: CaretRight,
  sparkle: Sparkle,
  warning: WarningCircle
} satisfies Record<string, PhosphorIcon>;

export type IconName = keyof typeof icons;

export function Icon({
  name,
  size = 20,
  className = '',
  weight = 'bold'
}: {
  name: IconName;
  size?: number;
  className?: string;
  weight?: 'regular' | 'bold' | 'fill';
}) {
  const Component = icons[name];
  return <Component className={className} size={size} weight={weight} aria-hidden="true" focusable="false" />;
}
