import type { BallEvent } from '../../../shared/types.js';
import { collectAllowedNumbers, extractNumbers, generateLLMText } from './llm.js';

function deterministicCommentary(ball: BallEvent): string {
  const { batter, bowler, score, batRuns, isWicket, wicketType, extraType, extras } = ball;
  const scoreTag = `${score.runs}/${score.wickets} (${score.overs})`;

  if (isWicket) {
    const outName = ball.dismissedBatter || batter;
    if (wicketType === 'bowled') {
      return `BOWLED! ${bowler} crashes through ${outName}'s defense! Score: ${scoreTag}.`;
    }
    if (wicketType === 'caught') {
      return `WICKET! ${outName} skies it and is caught off ${bowler}! Score: ${scoreTag}.`;
    }
    if (wicketType === 'lbw') {
      return `OUT LBW! ${bowler} traps ${outName} in front of the stumps! Score: ${scoreTag}.`;
    }
    if (wicketType === 'runout') {
      return `RUN OUT! Mix-up in the middle and ${outName} is short of the crease! Score: ${scoreTag}.`;
    }
    return `WICKET! ${bowler} dismisses ${outName} (${wicketType || 'out'})! Score: ${scoreTag}.`;
  }

  if (extraType === 'wide') {
    return `Wide ball from ${bowler}, ${extras} extra run${extras === 1 ? '' : 's'} added. Score: ${scoreTag}.`;
  }
  if (extraType === 'noball') {
    if (batRuns > 0) {
      return `No-ball by ${bowler} and ${batter} scores ${batRuns} off it! Free hit incoming. Score: ${scoreTag}.`;
    }
    return `No-ball called against ${bowler}, ${extras} extra run added. Score: ${scoreTag}.`;
  }
  if (extraType === 'bye' || extraType === 'legbye') {
    return `${extras} ${extraType === 'bye' ? 'bye' : 'leg bye'} taken by ${batter} off ${bowler}. Score: ${scoreTag}.`;
  }

  if (batRuns === 6) {
    return `SIX! ${batter} launches ${bowler} into the stands for a maximum! Score: ${scoreTag}.`;
  }
  if (batRuns === 4) {
    return `FOUR! ${batter} drives ${bowler} cleanly to the boundary rope! Score: ${scoreTag}.`;
  }
  if (batRuns === 3) {
    return `Good running! ${batter} pushes ${bowler} into the gap for 3 runs. Score: ${scoreTag}.`;
  }
  if (batRuns === 2) {
    return `${batter} works ${bowler} through the outfield and comes back for 2. Score: ${scoreTag}.`;
  }
  if (batRuns === 1) {
    return `${batter} rotates the strike with a single off ${bowler}. Score: ${scoreTag}.`;
  }
  return `Dot ball! ${bowler} keeps ${batter} quiet at ${scoreTag}.`;
}

export async function generateBallCommentary(ball: BallEvent): Promise<string> {
  const facts = {
    over: ball.over,
    ballInOver: ball.ballInOver,
    batter: ball.batter,
    bowler: ball.bowler,
    runs: ball.runs,
    batRuns: ball.batRuns,
    extras: ball.extras,
    extraType: ball.extraType,
    isWicket: ball.isWicket,
    wicketType: ball.wicketType,
    dismissedBatter: ball.dismissedBatter,
    score: `${ball.score.runs}/${ball.score.wickets}`,
    overs: ball.score.overs,
    runRate: ball.score.runRate,
  };

  const systemPrompt =
    'You are a crisp live cricket commentator. Write EXACTLY one exciting sentence of commentary using ONLY the provided ball JSON facts. Do NOT invent any shot distance, bowling speed, stadium name, crowd figure, or any number not in the JSON.';
  const llm = await generateLLMText(systemPrompt, JSON.stringify(facts), {
    maxTokens: 65,
    temperature: 0.35,
  });

  if (!llm) return deterministicCommentary(ball);

  const line = llm.text.replace(/\s+/g, ' ').replace(/^["']|["']$/g, '').trim();
  // Guardrail: reject any LLM commentary that invents numbers not in ball facts
  const allowed = collectAllowedNumbers(facts);
  // Allow common cricket numbers mentioned naturally if literally present in facts
  const nums = extractNumbers(line);
  const hasInventedNumber = nums.some((n) => !allowed.has(n));
  if (hasInventedNumber || line.length < 8 || line.length > 220) {
    return deterministicCommentary(ball);
  }
  return line;
}
