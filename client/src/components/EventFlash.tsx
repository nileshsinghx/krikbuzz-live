import { Flame, ShieldAlert, Zap, RefreshCw } from 'lucide-react';

export interface FlashEvent {
  id: string;
  kind: 'four' | 'six' | 'wicket' | 'replay';
  title: string;
  subtitle: string;
}

interface EventFlashProps {
  event: FlashEvent | null;
}

export function EventFlash({ event }: EventFlashProps) {
  if (!event) return null;

  const styles = {
    four: {
      wrap: 'border-emerald-400/60 bg-gradient-to-r from-emerald-600/95 to-teal-700/95 text-white shadow-emerald-900/60',
      Icon: Zap,
    },
    six: {
      wrap: 'border-amber-300/70 bg-gradient-to-r from-amber-500/95 to-orange-600/95 text-slate-950 shadow-amber-900/60',
      Icon: Flame,
    },
    wicket: {
      wrap: 'border-rose-300/70 bg-gradient-to-r from-rose-600/95 to-red-700/95 text-white shadow-rose-950/70',
      Icon: ShieldAlert,
    },
    replay: {
      wrap: 'border-sky-300/60 bg-gradient-to-r from-sky-600/95 to-emerald-700/95 text-white shadow-sky-950/60',
      Icon: RefreshCw,
    },
  }[event.kind];

  const Icon = styles.Icon;

  return (
    <div
      key={event.id}
      role="status"
      aria-live="assertive"
      className="pointer-events-none fixed bottom-20 right-3 z-40 flex justify-end px-1 sm:right-5 lg:bottom-5"
    >
      <div
        className={`animate-ball-pop flex max-w-sm items-center gap-3 rounded-2xl border px-4 py-2.5 shadow-2xl backdrop-blur-md ${styles.wrap}`}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-black/20">
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <p className="truncate font-[family-name:var(--font-display)] text-sm font-extrabold uppercase tracking-wider">
            {event.title}
          </p>
          <p className="truncate text-xs opacity-90">{event.subtitle}</p>
        </div>
      </div>
    </div>
  );
}
