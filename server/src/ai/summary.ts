import type { BallEvent, InningsSummaryData } from '../../../shared/types.js';
import { computeInningsStats } from '../cricket/stats.js';
import { collectAllowedNumbers, extractNumbers, generateLLMText } from './llm.js';

export async function generateInningsSummary(params: {
  round: number;
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  balls: BallEvent[];
}): Promise<InningsSummaryData> {
  const { round, innings, battingTeam, bowlingTeam, balls } = params;
  const stats = computeInningsStats(balls);

  const topBatter = [...stats.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
  const topBowler = [...stats.bowlers].sort(
    (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded
  )[0];
  const bestOver = [...stats.overTotals].sort((a, b) => b.runs - a.runs)[0];

  const fallbackHighlights: string[] = [];
  if (topBatter) {
    fallbackHighlights.push(
      `Top scorer: ${topBatter.name} with ${topBatter.runs} (${topBatter.balls} balls, ${topBatter.fours} fours, ${topBatter.sixes} sixes).`
    );
  }
  if (topBowler) {
    fallbackHighlights.push(
      `Best bowler: ${topBowler.name} with ${topBowler.wickets}/${topBowler.runsConceded} in ${topBowler.overs} overs.`
    );
  }
  if (bestOver) {
    fallbackHighlights.push(
      `Biggest over: Over ${bestOver.over} produced ${bestOver.runs} runs (${stats.fours} fours and ${stats.sixes} sixes overall).`
    );
  }
  while (fallbackHighlights.length < 3) {
    fallbackHighlights.push(
      `Team total: ${battingTeam} scored ${stats.runs}/${stats.wickets} in ${stats.overs} overs at ${stats.runRate} runs per over.`
    );
  }

  const fallbackSummary = `${battingTeam} posted ${stats.runs}/${stats.wickets} in ${stats.overs} overs (run rate ${stats.runRate}) against ${bowlingTeam}.`;

  const facts = {
    innings,
    battingTeam,
    bowlingTeam,
    runs: stats.runs,
    wickets: stats.wickets,
    overs: stats.overs,
    runRate: stats.runRate,
    fours: stats.fours,
    sixes: stats.sixes,
    extras: stats.extras.total,
    topBatter: topBatter || null,
    topBowler: topBowler || null,
    bestOver: bestOver || null,
  };

  const llm = await generateLLMText(
    'You summarize a completed cricket innings using ONLY the provided JSON facts. Never invent any numbers. Respond with valid JSON: {"summary": "one sentence", "highlights": ["highlight 1", "highlight 2", "highlight 3"]}.',
    JSON.stringify(facts),
    { maxTokens: 220, temperature: 0.2 }
  );

  let summary = fallbackSummary;
  let highlights = fallbackHighlights.slice(0, 3);

  if (llm) {
    try {
      const cleaned = llm.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(cleaned) as { summary?: string; highlights?: string[] };
      const allowed = collectAllowedNumbers(facts);
      allowed.add('3');
      const allText = [parsed.summary || '', ...(parsed.highlights || [])].join(' ');
      const badNumber = extractNumbers(allText).some((n) => !allowed.has(n));
      if (
        !badNumber &&
        typeof parsed.summary === 'string' &&
        parsed.summary.length > 10 &&
        Array.isArray(parsed.highlights) &&
        parsed.highlights.length === 3
      ) {
        summary = parsed.summary;
        highlights = parsed.highlights.map((h) => String(h).trim());
      }
    } catch {
      // keep deterministic fallback
    }
  }

  return {
    round,
    innings,
    battingTeam,
    bowlingTeam,
    runs: stats.runs,
    wickets: stats.wickets,
    overs: stats.overs,
    summary,
    highlights,
    createdAt: new Date().toISOString(),
  };
}
