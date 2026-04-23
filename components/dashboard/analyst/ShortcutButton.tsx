import { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const COLOR_SCHEMES: Record<string, string> = {
  amber: 'bg-gradient-to-br from-amber-500 to-orange-600 shadow-amber-500/25 hover:shadow-amber-500/35',
  rose: 'bg-gradient-to-br from-rose-500 to-pink-600 shadow-rose-500/25 hover:shadow-rose-500/35',
  emerald: 'bg-gradient-to-br from-emerald-500 to-teal-600 shadow-emerald-500/25 hover:shadow-emerald-500/35',
  cyan: 'bg-gradient-to-br from-cyan-500 to-blue-500 shadow-cyan-500/25 hover:shadow-cyan-500/35',
  fuchsia: 'bg-gradient-to-br from-fuchsia-500 to-pink-600 shadow-fuchsia-500/25 hover:shadow-fuchsia-500/35',
  blue: 'bg-gradient-to-br from-blue-500 to-indigo-600 shadow-blue-500/25 hover:shadow-blue-500/35',
  purple: 'bg-gradient-to-br from-purple-500 to-violet-600 shadow-purple-500/25 hover:shadow-purple-500/35',
  teal: 'bg-gradient-to-br from-teal-500 to-emerald-600 shadow-teal-500/25 hover:shadow-teal-500/35',
};

export interface ShortcutButtonProps {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  colorScheme: keyof typeof COLOR_SCHEMES;
  className?: string;
  badge?: ReactNode;
}

export function ShortcutButton({ label, icon, onClick, colorScheme, className, badge }: ShortcutButtonProps) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'group flex min-h-[68px] w-full items-center justify-between gap-3 rounded-[22px] px-4 py-3 text-left text-white transition-all duration-300 active:scale-[0.98] shadow-lg hover:shadow-xl',
        COLOR_SCHEMES[colorScheme],
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/12">
          {icon}
        </span>
        <span className="truncate text-sm font-bold tracking-tight sm:text-[15px]">
          {label}
        </span>
      </div>
      {badge && (
        <span className="inline-flex shrink-0 items-center rounded-full border border-white/20 bg-white/14 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.24em] text-white/92">
          {badge}
        </span>
      )}
    </button>
  );
}
