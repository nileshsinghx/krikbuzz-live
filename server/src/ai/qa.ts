import type { BallEvent, BatterStat, BowlerStat, MatchSummary } from '../../../shared/types.js';
import { computeInningsStats } from '../cricket/stats.js';
import { collectAllowedNumbers, extractNumbers, generateLLMText } from './llm.js';

export interface AskResponse {
  answer: string;
  grounded: boolean;
  refused: boolean;
  provider: string;
  sources: string[];
}

// Questions that live ball-by-ball match data CANNOT answer
const OUT_OF_SCOPE_PATTERN =
  /\b(weather|rain|temperature|forecast|humidity|ticket|price|salary|net worth|contract|age|height|wife|birthday|career|ipl|world cup|last year|next match|schedule|pitch moisture|umpire name|referee|tv channel|who will win|predict the winner|bet|odds|stock|election|president|capital of|recipe)\b/i;

function combineBatters(first: BatterStat[], second: BatterStat[]): BatterStat[] {
  const map = new Map<string, BatterStat>();
  for (const b of [...first, ...second]) {
    const existing = map.get(b.name);
    if (!existing) {
      map.set(b.name, { ...b });
    } else {
      existing.runs += b.runs;
      existing.balls += b.balls;
      existing.fours += b.fours;
      existing.sixes += b.sixes;
      existing.out = existing.out || b.out;
      existing.strikeRate =
        existing.balls > 0 ? Number(((existing.runs * 100) / existing.balls).toFixed(1)) : 0;
    }
  }
  return Array.from(map.values());
}

function combineBowlers(first: BowlerStat[], second: BowlerStat[]): BowlerStat[] {
  const map = new Map<string, BowlerStat>();
  for (const bw of [...first, ...second]) {
    const existing = map.get(bw.name);
    if (!existing) {
      map.set(bw.name, { ...bw });
    } else {
      existing.legalBalls += bw.legalBalls;
      existing.runsConceded += bw.runsConceded;
      existing.wickets += bw.wickets;
      existing.wides += bw.wides;
      existing.noBalls += bw.noBalls;
      existing.overs = `${Math.floor(existing.legalBalls / 6)}.${existing.legalBalls % 6}`;
      existing.economy =
        existing.legalBalls > 0
          ? Number(((existing.runsConceded * 6) / existing.legalBalls).toFixed(2))
          : 0;
    }
  }
  return Array.from(map.values());
}

export async function answerMatchQuestion(params: {
  question: string;
  summary: MatchSummary;
  firstInningsBalls: BallEvent[];
  secondInningsBalls: BallEvent[];
}): Promise<AskResponse> {
  const { question, summary, firstInningsBalls, secondInningsBalls } = params;
  const q = question.trim();
  const qLower = q.toLowerCase();

  // Explicit out-of-scope refusal
  if (OUT_OF_SCOPE_PATTERN.test(qLower)) {
    return {
      answer:
        "I can't answer that because the stored match data doesn't include that information. Try asking about the current score, overs, run rate, top scorer, wickets, boundaries, extras, or a specific player in this match.",
      grounded: true,
      refused: true,
      provider: 'guardrail',
      sources: ['scope-guardrail'],
    };
  }

  const firstStats = computeInningsStats(firstInningsBalls);
  const secondStats = computeInningsStats(secondInningsBalls);
  const currentStats = summary.innings === 2 ? secondStats : firstStats;
  const allBalls = [...firstInningsBalls, ...secondInningsBalls];
  const allBatters = combineBatters(firstStats.batters, secondStats.batters);
  const allBowlers = combineBowlers(firstStats.bowlers, secondStats.bowlers);

  if (allBalls.length === 0) {
    return {
      answer: `No deliveries have been recorded yet for ${summary.title}. Once the first ball is bowled, I can answer questions from the stored scorecard.`,
      grounded: true,
      refused: true,
      provider: 'deterministic',
      sources: ['balls'],
    };
  }

  const facts = {
    match: summary.title,
    status: summary.status,
    round: summary.round,
    innings: summary.innings,
    battingTeam: summary.battingTeam,
    bowlingTeam: summary.bowlingTeam,
    score: `${summary.score.runs}/${summary.score.wickets}`,
    runs: summary.score.runs,
    wickets: summary.score.wickets,
    overs: summary.score.overs,
    legalBalls: summary.score.legalBalls,
    runRate: summary.score.runRate,
    target: summary.score.target,
    requiredRunRate: summary.score.requiredRunRate,
    ballsRemaining: summary.score.ballsRemaining,
    resultText: summary.resultText,
    firstInnings: {
      team: summary.teamA.name,
      runs: firstStats.runs,
      wickets: firstStats.wickets,
      overs: firstStats.overs,
      runRate: firstStats.runRate,
      fours: firstStats.fours,
      sixes: firstStats.sixes,
      extras: firstStats.extras,
    },
    secondInnings:
      secondInningsBalls.length > 0
        ? {
            team: summary.teamB.name,
            runs: secondStats.runs,
            wickets: secondStats.wickets,
            overs: secondStats.overs,
            runRate: secondStats.runRate,
            fours: secondStats.fours,
            sixes: secondStats.sixes,
            extras: secondStats.extras,
          }
        : null,
    batters: allBatters,
    bowlers: allBowlers,
    currentInningsExtras: currentStats.extras,
    fallOfWickets: currentStats.fallOfWickets,
    lastBall: allBalls[allBalls.length - 1]
      ? {
          seq: allBalls[allBalls.length - 1].seq,
          over: allBalls[allBalls.length - 1].over,
          label: allBalls[allBalls.length - 1].label,
          batter: allBalls[allBalls.length - 1].batter,
          bowler: allBalls[allBalls.length - 1].bowler,
          runs: allBalls[allBalls.length - 1].runs,
          isWicket: allBalls[allBalls.length - 1].isWicket,
        }
      : null,
    recentOvers: currentStats.overTotals.slice(-6),
  };

  // Build deterministic grounded answer first (used as primary when no LLM key is set, or fallback if LLM fails/hallucinates)
  const deterministic = buildDeterministicAnswer(qLower, summary, firstStats, secondStats, currentStats, allBatters, allBowlers, allBalls);

  const systemPrompt = [
    'You are "Ask the match", a strictly grounded cricket stats assistant.',
    'Answer the user question using ONLY the exact facts in the MATCH_DATA JSON below.',
    'NEVER invent, estimate, or round any number differently from MATCH_DATA.',
    'If MATCH_DATA does not contain the answer, reply clearly that the stored match data cannot answer that question.',
    'Keep the answer concise (1-3 sentences).',
  ].join(' ');

  const llm = await generateLLMText(
    systemPrompt,
    `MATCH_DATA:\n${JSON.stringify(facts)}\n\nQUESTION: ${q}`,
    { maxTokens: 160, temperature: 0 }
  );

  if (!llm) {
    return deterministic;
  }

  // Verify every number in the LLM output exists in MATCH_DATA
  const allowedNumbers = collectAllowedNumbers(facts);
  // Allow literal numbers that appeared in the question itself (e.g. "last 5 balls")
  for (const qNum of extractNumbers(q)) allowedNumbers.add(qNum);

  const answerNumbers = extractNumbers(llm.text);
  const invented = answerNumbers.filter((n) => !allowedNumbers.has(n));
  if (invented.length > 0) {
    console.warn(`[AskMatch] Blocked ungrounded LLM numbers: ${invented.join(', ')}. Using deterministic answer.`);
    return {
      ...deterministic,
      sources: [...deterministic.sources, 'llm-numeric-guardrail'],
    };
  }

  const refused = /cannot answer|does not contain|doesn't include|don't have|not available in the/i.test(
    llm.text
  );

  return {
    answer: llm.text,
    grounded: true,
    refused,
    provider: llm.provider,
    sources: ['sqlite-balls', 'computed-stats', llm.provider],
  };
}

function buildDeterministicAnswer(
  qLower: string,
  summary: MatchSummary,
  firstStats: ReturnType<typeof computeInningsStats>,
  secondStats: ReturnType<typeof computeInningsStats>,
  currentStats: ReturnType<typeof computeInningsStats>,
  allBatters: BatterStat[],
  allBowlers: BowlerStat[],
  allBalls: BallEvent[]
): AskResponse {
  const src = ['sqlite-balls', 'computed-stats'];

  // Specific batter lookup
  const matchedBatter = allBatters.find((b) => {
    const parts = b.name.toLowerCase().split(' ');
    return qLower.includes(b.name.toLowerCase()) || parts.some((p) => p.length > 3 && qLower.includes(p));
  });
  const matchedBowler = allBowlers.find((bw) => {
    const parts = bw.name.toLowerCase().split(' ');
    return qLower.includes(bw.name.toLowerCase()) || parts.some((p) => p.length > 3 && qLower.includes(p));
  });

  // Top scorer / highest runs
  if (/top scorer|highest scorer|most runs|leading scorer|best batter|who scored the most/.test(qLower)) {
    const sorted = [...allBatters].sort((a, b) => b.runs - a.runs || a.balls - b.balls);
    const top = sorted[0];
    if (!top) {
      return { answer: 'No batter has recorded runs yet in this round.', grounded: true, refused: false, provider: 'deterministic', sources: src };
    }
    return {
      answer: `${top.name} is the top scorer in this match with ${top.runs} runs off ${top.balls} balls (${top.fours} fours, ${top.sixes} sixes, strike rate ${top.strikeRate}).`,
      grounded: true,
      refused: false,
      provider: 'deterministic',
      sources: [...src, 'batters'],
    };
  }

  // Top wicket-taker / best bowler
  if (/wicket.?taker|most wickets|best bowler|leading bowler|who took the most/.test(qLower)) {
    const sorted = [...allBowlers].sort(
      (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded
    );
    const top = sorted[0];
    if (!top) {
      return { answer: 'No bowling figures are recorded yet in this round.', grounded: true, refused: false, provider: 'deterministic', sources: src };
    }
    if (top.wickets === 0) {
      return {
        answer: `No wickets have fallen yet in this round. ${top.name} has bowled ${top.overs} overs for ${top.runsConceded} runs.`,
        grounded: true,
        refused: false,
        provider: 'deterministic',
        sources: [...src, 'bowlers'],
      };
    }
    return {
      answer: `${top.name} leads the bowling with ${top.wickets} wicket${top.wickets === 1 ? '' : 's'} for ${top.runsConceded} runs in ${top.overs} overs (economy ${top.economy}).`,
      grounded: true,
      refused: false,
      provider: 'deterministic',
      sources: [...src, 'bowlers'],
    };
  }

  // Specific player question
  if (matchedBatter && (!matchedBowler || /run|bat|score|six|four|strike|out/.test(qLower))) {
    return {
      answer: `${matchedBatter.name} has scored ${matchedBatter.runs} runs off ${matchedBatter.balls} balls (${matchedBatter.fours} fours, ${matchedBatter.sixes} sixes, strike rate ${matchedBatter.strikeRate})${matchedBatter.out ? ` — dismissed (${matchedBatter.dismissal}).` : ' (not out).'}` ,
      grounded: true,
      refused: false,
      provider: 'deterministic',
      sources: [...src, 'batters'],
    };
  }

  if (matchedBowler) {
    return {
      answer: `${matchedBowler.name} has figures of ${matchedBowler.wickets}/${matchedBowler.runsConceded} in ${matchedBowler.overs} overs (economy ${matchedBowler.economy}, ${matchedBowler.wides} wides, ${matchedBowler.noBalls} no-balls).`,
      grounded: true,
      refused: false,
      provider: 'deterministic',
      sources: [...src, 'bowlers'],
    };
  }

  // Sixes / fours / boundaries
  if (/six|four|boundar/.test(qLower)) {
    const totalFours = firstStats.fours + secondStats.fours;
    const totalSixes = firstStats.sixes + secondStats.sixes;
    return {
      answer: `In this match so far there have been ${totalFours} fours and ${totalSixes} sixes. Current innings (${summary.battingTeam}) has ${currentStats.fours} fours and ${currentStats.sixes} sixes.`,
      grounded: true,
      refused: false,
      provider: 'deterministic',
      sources: [...src, 'boundaries'],
    };
  }

  // Extras
  if (/extra|wide|no.?ball/.test(qLower)) {
    const e = currentStats.extras;
    return {
      answer: `${summary.battingTeam}'s innings has ${e.total} extras (${e.wides} wides, ${e.noBalls} no-balls, ${e.byes} byes, ${e.legByes} leg-byes).`,
      grounded: true,
      refused: false,
      provider: 'deterministic',
      sources: [...src, 'extras'],
    };
  }

  // Last wicket / fall of wickets
  if (/wicket|who got out|fall of/.test(qLower)) {
    const fow = currentStats.fallOfWickets;
    if (fow.length === 0) {
      return {
        answer: `No wickets have fallen in ${summary.battingTeam}'s innings yet (${summary.score.runs}/0 in ${summary.score.overs} overs).`,
        grounded: true,
        refused: false,
        provider: 'deterministic',
        sources: [...src, 'fall-of-wickets'],
      };
    }
    const last = fow[fow.length - 1];
    return {
      answer: `${fow.length} wicket${fow.length === 1 ? '' : 's'} have fallen in ${summary.battingTeam}'s innings. Most recent: ${last.batter} out (${last.type || 'wicket'}) by ${last.bowler} at ${last.score} (${last.overs} overs).`,
      grounded: true,
      refused: false,
      provider: 'deterministic',
      sources: [...src, 'fall-of-wickets'],
    };
  }

  // Last ball / latest delivery
  if (/last ball|previous ball|latest ball|just happened/.test(qLower)) {
    const last = allBalls[allBalls.length - 1];
    return {
      answer: `Latest delivery (#${last.seq}, over ${last.over}): ${last.bowler} to ${last.batter} — ${last.label}${last.commentary ? `. ${last.commentary}` : '.'}`,
      grounded: true,
      refused: false,
      provider: 'deterministic',
      sources: [...src, 'last-ball'],
    };
  }

  // Target / chase / required run rate
  if (/target|need|chase|required|rrr/.test(qLower)) {
    if (summary.innings === 1) {
      return {
        answer: `It is currently the 1st innings (${summary.battingTeam} ${summary.score.runs}/${summary.score.wickets} in ${summary.score.overs} overs), so no target has been set yet.`,
        grounded: true,
        refused: false,
        provider: 'deterministic',
        sources: [...src, 'score'],
      };
    }
    const needed = Math.max(0, (summary.score.target ?? 0) - summary.score.runs);
    return {
      answer: `${summary.battingTeam} need ${needed} runs from ${summary.score.ballsRemaining} balls to chase ${summary.score.target}${summary.score.requiredRunRate !== null ? ` (required run rate ${summary.score.requiredRunRate}).` : '.'}`,
      grounded: true,
      refused: false,
      provider: 'deterministic',
      sources: [...src, 'score'],
    };
  }

  // Score / run rate / overs / summary
  if (/score|run rate|crr|over|status|who is batting|who is winning|how many runs/.test(qLower)) {
    const targetBit =
      summary.score.target !== null
        ? ` Target: ${summary.score.target} (${summary.score.ballsRemaining} balls remaining).`
        : '';
    return {
      answer: `${summary.battingTeam} are ${summary.score.runs}/${summary.score.wickets} in ${summary.score.overs} overs (run rate ${summary.score.runRate}) against ${summary.bowlingTeam}.${targetBit}${summary.resultText ? ` Result: ${summary.resultText}.` : ''}`,
      grounded: true,
      refused: false,
      provider: 'deterministic',
      sources: [...src, 'score'],
    };
  }

  // If the question doesn't match any supported match-data query, honestly refuse rather than hallucinate
  return {
    answer:
      "The stored match data doesn't directly answer that question. I can only answer from live ball-by-ball facts such as current score, overs, run rate, top scorer, top wicket-taker, boundaries, extras, wickets, target, or stats for players in this match.",
    grounded: true,
    refused: true,
    provider: 'deterministic',
    sources: src,
  };
}
