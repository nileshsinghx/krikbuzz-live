import { useState, type FormEvent } from 'react';
import { Mic, MicOff, Send, Sparkles, Volume2, ShieldCheck, AlertTriangle } from 'lucide-react';
import { api } from '../api';

interface AskMatchPanelProps {
  matchId: string;
}

interface QaItem {
  id: string;
  question: string;
  answer: string;
  refused: boolean;
  provider: string;
  sources: string[];
  latencyMs: number;
}

const QUICK_PROMPTS = [
  'Who is the top scorer?',
  'What is the current score and run rate?',
  'Who has the most wickets?',
  'How many sixes and fours?',
  "What's the weather at the stadium?",
];

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function AskMatchPanel({ matchId }: AskMatchPanelProps) {
  const [question, setQuestion] = useState('');
  const [items, setItems] = useState<QaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || loading) return;
    setLoading(true);
    setQuestion('');
    setVoiceNote(null);
    const t0 = performance.now();
    try {
      const res = await api.askMatch(matchId, trimmed);
      const latencyMs = Math.max(1, Math.round(performance.now() - t0));
      setItems((prev) => [
        {
          id: `${Date.now()}`,
          question: trimmed,
          answer: res.answer,
          refused: res.refused,
          provider: res.provider,
          sources: res.sources || [],
          latencyMs,
        },
        ...prev,
      ]);
      if (speakReplies && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(res.answer);
        utter.rate = 1.05;
        window.speechSynthesis.speak(utter);
      }
    } catch (err) {
      setItems((prev) => [
        {
          id: `${Date.now()}`,
          question: trimmed,
          answer: err instanceof Error ? err.message : 'Unable to answer right now.',
          refused: true,
          provider: 'error',
          sources: [],
          latencyMs: Math.max(1, Math.round(performance.now() - t0)),
        },
        ...prev,
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(question);
  };

  const handleVoice = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setVoiceNote('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }
    const recognition = new SR();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    setListening(true);
    setVoiceNote('Listening... ask about score, top scorer, or wickets.');

    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript || '';
      setListening(false);
      if (transcript) {
        setQuestion(transcript);
        void ask(transcript);
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setVoiceNote('Could not capture voice. Please try again or type your question.');
    };
    recognition.onend = () => {
      setListening(false);
    };
    recognition.start();
  };

  return (
    <section
      aria-label="Ask the match AI assistant"
      className="flex h-[460px] flex-col rounded-2xl border border-white/10 bg-[#0c1a15]"
    >
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-bold text-white">Ask the Match</h3>
        </div>
        <button
          type="button"
          onClick={() => setSpeakReplies((v) => !v)}
          aria-pressed={speakReplies}
          title="Toggle voice read-aloud"
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
            speakReplies
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
              : 'border-white/10 bg-white/5 text-slate-400 hover:text-white'
          }`}
        >
          <Volume2 className="h-3 w-3" /> {speakReplies ? 'Voice On' : 'Read Aloud'}
        </button>
      </div>

      {/* Quick Prompt Chips */}
      <div className="thin-scroll flex gap-1.5 overflow-x-auto border-b border-white/5 px-3 py-2">
        {QUICK_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => void ask(p)}
            className="shrink-0 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-200 transition hover:bg-emerald-500/20"
          >
            {p}
          </button>
        ))}
      </div>

      <div className="thin-scroll flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
        {items.length === 0 ? (
          <div className="rounded-xl border border-white/5 bg-black/20 p-4 text-center text-xs text-slate-400">
            <ShieldCheck className="mx-auto mb-2 h-6 w-6 text-emerald-400" />
            <p className="font-medium text-slate-200">Strictly grounded in live DB stats</p>
            <p className="mt-1">
              Ask any question about the match. I verify every number against stored ball data and refuse questions the data can&apos;t answer.
            </p>
          </div>
        ) : (
          items.map((item) => (
            <article key={item.id} className="space-y-1.5 rounded-xl border border-white/10 bg-black/25 p-3">
              <p className="text-xs font-semibold text-emerald-300">Q: {item.question}</p>
              <p className="text-xs leading-relaxed text-slate-100">{item.answer}</p>
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10px]">
                {item.refused ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-300">
                    <AlertTriangle className="h-2.5 w-2.5" /> Guardrail refusal
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300">
                    <ShieldCheck className="h-2.5 w-2.5" /> Verified ({item.provider})
                  </span>
                )}
                <span className="text-slate-500 tabular-nums">{item.latencyMs}ms</span>
              </div>
              {item.sources.length > 0 && (
                <details className="pt-1 text-[10px] text-slate-400">
                  <summary className="cursor-pointer select-none font-medium text-slate-400 hover:text-emerald-300">
                    View grounding proof
                  </summary>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {item.sources.map((src) => (
                      <span
                        key={src}
                        className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[9px] text-slate-300"
                      >
                        {src}
                      </span>
                    ))}
                  </div>
                </details>
              )}
            </article>
          ))
        )}
      </div>

      {voiceNote && (
        <div className="mx-3 mb-1.5 text-[11px] text-emerald-300" role="status">
          {voiceNote}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2 border-t border-white/10 p-3">
        <button
          type="button"
          onClick={handleVoice}
          aria-label="Ask using voice"
          title="Voice Ask the Match"
          className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
            listening
              ? 'animate-pulse border-rose-400 bg-rose-500/20 text-rose-300'
              : 'border-white/10 bg-white/5 text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300'
          }`}
        >
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about score, top scorer, wickets..."
          aria-label="Ask the match question"
          className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500"
        />
        <button
          type="submit"
          disabled={loading}
          aria-label="Submit question"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </section>
  );
}
