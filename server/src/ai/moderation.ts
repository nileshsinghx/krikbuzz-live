import { generateLLMText, getActiveLLMProvider } from './llm.js';

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  provider: string;
}

// Normalized profanity, hate speech, slur, and violent harassment patterns
const BLOCKED_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\b(kill yourself|kys|go die|i will kill you|murder you|bomb threat)\b/i, reason: 'Violent threat or self-harm encouragement' },
  { pattern: /\b(f+u+c+k+|m+o+t+h+e+r+f+u+c+k+|b+i+t+c+h+|c+u+n+t+|a+s+s+h+o+l+e+|d+i+c+k+h+e+a+d+|b+a+s+t+a+r+d+|s+l+u+t+|w+h+o+r+e+)\b/i, reason: 'Profanity or abusive language' },
  { pattern: /\b(idiot|moron|stupid bastard|loser idiot|scumbag|piece of shit|bullshit|shithead)\b/i, reason: 'Personal abuse or profanity' },
  { pattern: /\b(chutiya|madarchod|bhenchod|bc|mc|harami|kutta|gandu|randi|saala bastard)\b/i, reason: 'Abusive language' },
  { pattern: /\b(n+i+g+g+e+r+|f+a+g+g+o+t+|r+e+t+a+r+d+|p+a+k+i+)\b/i, reason: 'Hate speech or slur' },
  { pattern: /(.)\1{9,}/i, reason: 'Spam (excessive repeated characters)' },
  { pattern: /\b(free crypto|click here to win|guaranteed profit|whatsapp me for fix|match fixing tip)\b/i, reason: 'Spam or scam solicitation' },
];

function normalizeLeetspeak(input: string): string {
  return input
    .toLowerCase()
    .replace(/@/g, 'a')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4/g, 'a')
    .replace(/5/g, 's')
    .replace(/\$/g, 's')
    .replace(/7/g, 't')
    .replace(/[\*_.\-]+(?=[a-z])/g, '');
}

export function ruleBasedModeration(text: string): ModerationResult {
  const trimmed = text.trim();
  if (!trimmed) {
    return { allowed: false, reason: 'Empty message', provider: 'rules' };
  }
  const normalized = normalizeLeetspeak(trimmed);
  for (const { pattern, reason } of BLOCKED_PATTERNS) {
    if (pattern.test(trimmed) || pattern.test(normalized)) {
      return { allowed: false, reason, provider: 'rules' };
    }
  }
  return { allowed: true, provider: 'rules' };
}

export async function moderateChatMessage(text: string): Promise<ModerationResult> {
  // Layer 1: deterministic fast check (catches obvious abuse/spam immediately)
  const ruleCheck = ruleBasedModeration(text);
  if (!ruleCheck.allowed) return ruleCheck;

  // Layer 2: optional LLM classifier for subtle toxicity/harassment
  const provider = getActiveLLMProvider();
  if (provider === 'deterministic') {
    return ruleCheck;
  }

  const systemPrompt =
    'You are a strict live cricket chat moderator. Classify whether the user message contains abuse, harassment, hate speech, threats, profanity, sexual content, or spam. Sports banter like "what a six!" or "terrible bowling!" is ALLOWED. Respond with ONLY valid JSON: {"allowed": true} or {"allowed": false, "reason": "short reason"}.';
  const result = await generateLLMText(systemPrompt, JSON.stringify({ message: text }), {
    maxTokens: 60,
    temperature: 0,
  });

  if (!result) return ruleCheck;

  try {
    const cleaned = result.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleaned) as { allowed?: boolean; reason?: string };
    if (parsed.allowed === false) {
      return {
        allowed: false,
        reason: parsed.reason || 'Flagged by AI moderation',
        provider: result.provider,
      };
    }
    return { allowed: true, provider: result.provider };
  } catch {
    return ruleCheck;
  }
}
