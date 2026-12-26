import { useState } from 'react';
import { ShieldCheck, Play, Pause, RotateCcw, Zap } from 'lucide-react';
import { api } from '../api';

interface AdminControlsProps {
  matchId: string;
  paused: boolean;
}

export function AdminControls({ matchId, paused }: AdminControlsProps) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const trigger = async (
    action: 'ball' | 'dot' | 'four' | 'six' | 'wicket' | 'wide' | 'noball' | 'pause' | 'resume' | 'reset'
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.simulate(matchId, action);
      setFeedback(
        res.ball ? `Simulated #${res.ball.seq}: ${res.ball.label}` : `Action "${action}" executed`
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Simulation failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Admin simulator controls"
      className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
          <ShieldCheck className="h-4 w-4" /> Admin Controls
        </span>
        {feedback && <span className="text-[11px] text-amber-200">{feedback}</span>}
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <button
          disabled={busy}
          onClick={() => trigger('ball')}
          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          <Zap className="h-3 w-3" /> Next Ball
        </button>
        <button
          disabled={busy}
          onClick={() => trigger('four')}
          className="rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50"
        >
          4
        </button>
        <button
          disabled={busy}
          onClick={() => trigger('six')}
          className="rounded-lg bg-amber-400/20 px-2.5 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-400/30 disabled:opacity-50"
        >
          6
        </button>
        <button
          disabled={busy}
          onClick={() => trigger('wicket')}
          className="rounded-lg bg-rose-500/25 px-2.5 py-1.5 text-xs font-bold text-rose-200 hover:bg-rose-500/40 disabled:opacity-50"
        >
          Wicket
        </button>
        <button
          disabled={busy}
          onClick={() => trigger('wide')}
          className="rounded-lg bg-sky-500/20 px-2.5 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/30 disabled:opacity-50"
        >
          Wide
        </button>
        <button
          disabled={busy}
          onClick={() => trigger('noball')}
          className="rounded-lg bg-sky-500/20 px-2.5 py-1.5 text-xs font-semibold text-sky-300 hover:bg-sky-500/30 disabled:opacity-50"
        >
          No-ball
        </button>
        <button
          disabled={busy}
          onClick={() => trigger(paused ? 'resume' : 'pause')}
          className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-50"
        >
          {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
          {paused ? 'Resume' : 'Pause'}
        </button>
        <button
          disabled={busy}
          onClick={() => trigger('reset')}
          className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-50"
        >
          <RotateCcw className="h-3 w-3" /> New Round
        </button>
      </div>
    </section>
  );
}
