import {
  Bell,
  BellOff,
  LogOut,
  ShieldCheck,
  User,
  Wifi,
  WifiOff,
  RefreshCw,
  Volume2,
  VolumeX,
  Activity,
  Sun,
  Moon,
  Eye,
} from 'lucide-react';
import type { ConnectionStatus } from '../hooks/useLiveMatch';
import type { ThemeMode } from '../hooks/useTheme';
import type { UserPublic } from '../types';

interface HeaderProps {
  status: ConnectionStatus;
  lastSeq: number;
  liveViewers: number;
  latencyMs: number | null;
  replayedCount: number;
  dropCountdown: number;
  user: UserPublic | null;
  wicketAlerts: boolean;
  sfxEnabled: boolean;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onToggleWicketAlerts: () => void;
  onToggleSfx: () => void;
  onSimulateDrop: () => void;
  onOpenOps: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function Header({
  status,
  lastSeq,
  liveViewers,
  latencyMs,
  replayedCount,
  dropCountdown,
  user,
  wicketAlerts,
  sfxEnabled,
  theme,
  onToggleTheme,
  onToggleWicketAlerts,
  onToggleSfx,
  onSimulateDrop,
  onOpenOps,
  onOpenAuth,
  onLogout,
}: HeaderProps) {
  const statusMeta = {
    live: {
      label: 'LIVE',
      classes: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
      dot: 'bg-emerald-400',
      Icon: Wifi,
    },
    connecting: {
      label: 'SYNC',
      classes: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      dot: 'bg-amber-400',
      Icon: RefreshCw,
    },
    reconnecting: {
      label: 'RECONNECTING',
      classes: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      dot: 'bg-amber-400',
      Icon: RefreshCw,
    },
    offline: {
      label: 'OFFLINE',
      classes: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
      dot: 'bg-rose-400',
      Icon: WifiOff,
    },
  }[status];

  const StatusIcon = statusMeta.Icon;

  return (
    <header className="sticky top-0 z-30 border-b border-emerald-500/15 bg-[#07110d]/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 shadow-lg shadow-emerald-900/40">
            <span className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-white">
              K
            </span>
            {status === 'live' && (
              <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#07110d] bg-emerald-400" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate font-[family-name:var(--font-display)] text-base font-bold tracking-tight text-white sm:text-lg">
                Krikbuzz <span className="text-emerald-400">Live</span>
              </h1>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold tracking-wider ${statusMeta.classes}`}
                role="status"
                aria-label={`Connection status: ${statusMeta.label}`}
              >
                <StatusIcon className={`h-2.5 w-2.5 ${status === 'reconnecting' || status === 'connecting' ? 'animate-spin' : ''}`} />
                {statusMeta.label}
              </span>
              <span
                className="hidden items-center gap-1 rounded-full border border-rose-500/25 bg-rose-500/10 px-2 py-0.5 text-[10px] font-bold text-rose-300 tabular-nums sm:inline-flex"
                title="Active live viewers connected via WebSocket"
              >
                <Eye className="h-2.5 w-2.5" />
                {liveViewers} watching
              </span>
            </div>
            <p className="truncate text-[11px] text-slate-400 tabular-nums">
              {dropCountdown > 0 ? (
                <span className="text-amber-300">Simulating drop… reconnecting in {dropCountdown}s</span>
              ) : replayedCount > 0 ? (
                <span className="text-emerald-300">Caught up +{replayedCount} missed ball{replayedCount === 1 ? '' : 's'}!</span>
              ) : (
                <>
                  Seq #{lastSeq}
                  {latencyMs !== null && status === 'live' ? (
                    <span className="text-emerald-400/90"> · {latencyMs}ms WS</span>
                  ) : (
                    ' · Real-time match centre'
                  )}
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to Light (Day) mode (T)' : 'Switch to Dark (Night) mode (T)'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-amber-300 transition hover:border-amber-400/40 hover:bg-amber-400/10"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenOps}
            title="Open live system pipeline & telemetry monitor"
            aria-label="Open live pipeline monitor"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-emerald-300 transition hover:border-emerald-500/40 hover:bg-emerald-500/10"
          >
            <Activity className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={dropCountdown > 0}
            onClick={onSimulateDrop}
            title="Drop WebSocket for 6s then reconnect with ?since=<seq> to prove zero-gap replay"
            className="hidden h-9 items-center gap-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 text-[11px] font-semibold text-sky-200 transition hover:bg-sky-500/20 disabled:opacity-50 md:inline-flex"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${dropCountdown > 0 ? 'animate-spin' : ''}`} />
            {dropCountdown > 0 ? `Drop ${dropCountdown}s` : 'Test Replay'}
          </button>

          <button
            type="button"
            onClick={onToggleSfx}
            title={sfxEnabled ? 'Mute stadium sound effects (M)' : 'Enable stadium sound effects (M)'}
            aria-label={sfxEnabled ? 'Mute sound effects' : 'Enable sound effects'}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition ${
              sfxEnabled
                ? 'border-amber-400/40 bg-amber-400/15 text-amber-300 hover:bg-amber-400/25'
                : 'border-white/10 bg-white/5 text-slate-300 hover:border-white/20 hover:text-white'
            }`}
          >
            {sfxEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleWicketAlerts}
            title={wicketAlerts ? 'Wicket alerts enabled' : 'Enable wicket push alerts'}
            aria-label={wicketAlerts ? 'Disable wicket push notifications' : 'Enable wicket push notifications'}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition ${
              wicketAlerts
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                : 'border-white/10 bg-white/5 text-slate-300 hover:border-white/20 hover:text-white'
            }`}
          >
            {wicketAlerts ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
          </button>

          {user ? (
            <div className="flex items-center gap-1.5">
              <div className="hidden items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs sm:flex">
                {user.role === 'admin' ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
                ) : (
                  <User className="h-3.5 w-3.5 text-emerald-400" />
                )}
                <span className="max-w-[110px] truncate font-medium text-slate-100">{user.name}</span>
                {user.role === 'admin' && (
                  <span className="rounded bg-amber-500/20 px-1 py-0.5 text-[9px] font-bold uppercase text-amber-300">
                    Admin
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={onLogout}
                title="Sign out"
                aria-label="Sign out"
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs font-medium text-slate-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-200"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-semibold text-slate-950 shadow-md shadow-emerald-950/50 transition hover:bg-emerald-400"
            >
              <User className="h-3.5 w-3.5" />
              Sign in
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
