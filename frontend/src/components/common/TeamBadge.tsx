interface TeamBadgeProps {
  shortName: string;
  size?: 'sm' | 'md' | 'lg';
}

const PALETTES: Record<string, string> = {
  MMV: 'from-sky-500 to-navy-700 text-white ring-sky-400/40',
  BBL: 'from-rose-500 to-amber-600 text-white ring-rose-400/40',
};

export function TeamBadge({ shortName, size = 'md' }: TeamBadgeProps) {
  const code = (shortName || 'KB').slice(0, 3).toUpperCase();
  const palette = PALETTES[code] || 'from-pitch-500 to-navy-700 text-white ring-pitch-400/40';
  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 text-xs'
      : size === 'lg'
      ? 'h-12 w-12 text-base'
      : 'h-10 w-10 text-sm';

  return (
    <div
      className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br font-extrabold tracking-tight shadow-sm ring-1 ${palette} ${sizeClass}`}
      aria-hidden="true"
    >
      {code}
    </div>
  );
}
