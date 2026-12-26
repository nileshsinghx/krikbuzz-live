import type { MatchDetail } from '../types';

interface ScorecardStatsProps {
  match: MatchDetail;
}

export function ScorecardStats({ match }: ScorecardStatsProps) {
  return (
    <div className="space-y-4">
      {/* Batting Table */}
      <section aria-label="Batting scorecard" className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c1a15]">
        <div className="border-b border-white/10 px-4 py-3">
          <h3 className="text-sm font-bold text-white">
            {match.battingTeam} Batting (Innings {match.innings})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-black/25 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Batter</th>
                <th className="px-2 py-2.5 text-right">R</th>
                <th className="px-2 py-2.5 text-right">B</th>
                <th className="px-2 py-2.5 text-right">4s</th>
                <th className="px-2 py-2.5 text-right">6s</th>
                <th className="px-4 py-2.5 text-right">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 tabular-nums">
              {match.batters.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                    No batting stats yet.
                  </td>
                </tr>
              ) : (
                match.batters.map((b) => (
                  <tr key={b.name} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-white">
                        {b.name} {!b.out && <span className="text-emerald-400">*</span>}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {b.out ? b.dismissal : 'not out'}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-right font-bold text-white">{b.runs}</td>
                    <td className="px-2 py-2.5 text-right text-slate-300">{b.balls}</td>
                    <td className="px-2 py-2.5 text-right text-slate-300">{b.fours}</td>
                    <td className="px-2 py-2.5 text-right text-slate-300">{b.sixes}</td>
                    <td className="px-4 py-2.5 text-right text-emerald-300">{b.strikeRate}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bowling Table */}
      <section aria-label="Bowling figures" className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c1a15]">
        <div className="border-b border-white/10 px-4 py-3">
          <h3 className="text-sm font-bold text-white">{match.bowlingTeam} Bowling</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-black/25 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Bowler</th>
                <th className="px-2 py-2.5 text-right">O</th>
                <th className="px-2 py-2.5 text-right">R</th>
                <th className="px-2 py-2.5 text-right">W</th>
                <th className="px-4 py-2.5 text-right">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 tabular-nums">
              {match.bowlers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                    No bowling stats yet.
                  </td>
                </tr>
              ) : (
                match.bowlers.map((bw) => (
                  <tr key={bw.name} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-2.5 font-semibold text-white">{bw.name}</td>
                    <td className="px-2 py-2.5 text-right text-slate-300">{bw.overs}</td>
                    <td className="px-2 py-2.5 text-right text-slate-300">{bw.runsConceded}</td>
                    <td className="px-2 py-2.5 text-right font-bold text-rose-300">{bw.wickets}</td>
                    <td className="px-4 py-2.5 text-right text-emerald-300">{bw.economy}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Fall of Wickets */}
      {match.fallOfWickets.length > 0 && (
        <section aria-label="Fall of wickets" className="rounded-2xl border border-white/10 bg-[#0c1a15] p-4">
          <h3 className="text-sm font-bold text-white">Fall of Wickets</h3>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {match.fallOfWickets.map((f) => (
              <span
                key={f.wicketNumber}
                className="rounded-lg border border-rose-500/20 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-100 tabular-nums"
              >
                <strong>
                  {f.score}-{f.wicketNumber}
                </strong>{' '}
                ({f.batter}, {f.overs} ov)
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
