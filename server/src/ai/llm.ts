import { config } from '../config.js';

export type LLMProviderName = 'gemini' | 'groq' | 'openrouter' | 'openai' | 'deterministic';

export interface LLMResult {
  text: string;
  provider: LLMProviderName;
}

export function getActiveLLMProvider(): LLMProviderName {
  if (config.geminiApiKey) return 'gemini';
  if (config.groqApiKey) return 'groq';
  if (config.openRouterApiKey) return 'openrouter';
  if (config.openaiApiKey) return 'openai';
  return 'deterministic';
}

export async function generateLLMText(
  systemPrompt: string,
  userPrompt: string,
  options: { maxTokens?: number; temperature?: number } = {}
): Promise<LLMResult | null> {
  const provider = getActiveLLMProvider();
  if (provider === 'deterministic') return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.aiTimeoutMs);
  const maxTokens = options.maxTokens ?? 180;
  const temperature = options.temperature ?? 0.2;

  try {
    if (provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { maxOutputTokens: maxTokens, temperature },
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      return text ? { text, provider } : null;
    }

    const endpoint =
      provider === 'groq'
        ? 'https://api.groq.com/openai/v1/chat/completions'
        : provider === 'openrouter'
          ? 'https://openrouter.ai/api/v1/chat/completions'
          : 'https://api.openai.com/v1/chat/completions';

    const apiKey =
      provider === 'groq'
        ? config.groqApiKey
        : provider === 'openrouter'
          ? config.openRouterApiKey
          : config.openaiApiKey;

    const model =
      provider === 'groq'
        ? config.groqModel
        : provider === 'openrouter'
          ? config.openRouterModel
          : config.openaiModel;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        temperature,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    return text ? { text, provider } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Extracts all numeric tokens from a piece of text so we can verify
 * an LLM answer did not invent numbers missing from source data.
 */
export function extractNumbers(text: string): string[] {
  const matches = text.match(/\b\d+(?:\.\d+)?\b/g);
  return matches ? matches : [];
}

/**
 * Recursively collects all numeric values (and overs-like strings) from an object into a Set of strings.
 */
export function collectAllowedNumbers(value: unknown, out: Set<string> = new Set()): Set<string> {
  if (value === null || value === undefined) return out;
  if (typeof value === 'number' && Number.isFinite(value)) {
    out.add(String(value));
    if (Number.isInteger(value)) {
      out.add(String(value));
    } else {
      out.add(value.toFixed(1));
      out.add(value.toFixed(2));
      out.add(String(Math.round(value)));
    }
    return out;
  }
  if (typeof value === 'string') {
    for (const num of extractNumbers(value)) out.add(num);
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectAllowedNumbers(item, out);
    return out;
  }
  if (typeof value === 'object') {
    for (const v of Object.values(value as Record<string, unknown>)) {
      collectAllowedNumbers(v, out);
    }
  }
  return out;
}
