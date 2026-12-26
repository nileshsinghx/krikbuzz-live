import { useEffect, useState } from 'react';
import { Activity, ArrowRight, Database, Radio, Server, ShieldCheck, Sparkles, X } from 'lucide-react';
import type { ConnectionStatus } from '../hooks/useLiveMatch';

interface HealthInfo {
  status: string;
  instance?: string;
  bus?: string;
  aiProvider?: string;
  wsClients?: number;
  uptimeSeconds?: number;
}

interface LiveTelemetryModalProps {
  open: boolean;
  onClose: () => void;
  status: ConnectionStatus;
  lastSeq: number;
  latencyMs: number | null;
  onSimulateDrop: () => void;
}

export function LiveTelemetryModal({
  open,
  onClose,
  status,
  lastSeq,
  latencyMs,
  onSimulateDrop,
}: LiveTelemetryModalProps) {
  const [health, setHealth] = useState<HealthInfo | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const load = () => {
      fetch('/api/health')
        .then((r) => r.json())
        .then((data: HealthInfo) => {
          if (active) setHealth(data);
        })
        .catch(() => {});
    };
    load();
    const t = window.setInterval(load, 2500);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, [open]);

  if (!open) return null;

  const nodes = [
    { label: 'Simulator', sub: '2.5s tick', Icon: Radio, color: 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10' },
    { label: 'SQLite WAL', sub: `seq #${lastSeq}`, Icon: Database, color: 'text-sky-300 border-sky-500/30 bg-sky-500/10' },
    { label: health?.bus === 'redis' ? 'Redis Bus' : 'Event Bus', sub: health?.bus || 'local', Icon: Server, color: 'text-amber-300 border-amber-500/30 bg-amber-500/10' },
    { label: 'WS Hub', sub: `${health?.wsClients ?? 1} live`, Icon: Activity, color: 'text-purple-300 border-purple-500/30 bg-purple-500/10' },
    { label: 'AI Guard', sub: health?.aiProvider || 'grounded', Icon: Sparkles, color: 'text-rose-300 border-rose-500/30 bg-rose-500/10' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ops-modal-title"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-emerald-500/25 bg-[#0c1a15] p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 id="ops-modal-title" className="flex items-center gap-2 text-base font-bold text-white">
              <Activity className="h-4 w-4 text-emerald-400" /> Live System & Pipeline Monitor
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Real-time data pipeline powering Krikbuzz Live
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close live monitor"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Pictorial Pipeline */}
        <div className="mt-4 flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
          {nodes.map((node, i) => {
            const Icon = node.Icon;
            return (
              <div key={node.label} className="flex items-center gap-2 sm:flex-1">
                <div className={`flex w-full flex-col items-center rounded-xl border p-2.5 text-center ${node.color}`}>
                  <Icon className="h-4 w-4" />
                  <span className="mt-1 text-[11px] font-bold text-white">{node.label}</span>
                  <span className="text-[9px] opacity-85 tabular-nums">{node.sub}</span>
                </div>
                {i < nodes.length - 1 && (
                  <ArrowRight className="hidden h-3.5 w-3.5 shrink-0 text-slate-500 sm:block" />
                )}
              </div>
            );
          })}
        </div>

        {/* Live Telemetry Cards */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded-xl border border-white/10 bg-black/25 p-3">
            <p className="text-[10px] uppercase tracking-wider text-slate-400">WS Status</p>
            <p className="mt-1 text-sm font-bold uppercase text-emerald-300">{status}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 p-3">
            <p className="text-[10px] uppercase tracking-wider text-slate-400">WS Latency</p>
            <p className="mt-1 text-sm font-bold text-white tabular-nums">
              {latencyMs !== null ? `${latencyMs} ms` : '—'}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 p-3">
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Connected</p>
            <p className="mt-1 text-sm font-bold text-white tabular-nums">
              {health?.wsClients ?? '—'} client{health?.wsClients === 1 ? '' : 's'}
            </p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/25 p-3">
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Uptime</p>
            <p className="mt-1 text-sm font-bold text-white tabular-nums">
              {health?.uptimeSeconds !== undefined ? `${health.uptimeSeconds}s` : '—'}
            </p>
          </div>
        </div>

        {/* Key Guarantees & Interactive Trigger */}
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-white/10 bg-black/25 p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2 text-xs text-slate-300">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <span>
              Instance <strong className="font-mono text-white">{health?.instance || 'local'}</strong> · Monotonic sequence{' '}
              <strong className="text-emerald-300 tabular-nums">#{lastSeq}</strong> · Race-free replay buffer enabled
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onSimulateDrop();
            }}
            className="shrink-0 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-sky-400"
          >
            Simulate 6s Drop & Replay
          </button>
        </div>
      </div>
    </div>
  );
}
