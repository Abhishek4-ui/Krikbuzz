import { FormEvent, useState } from 'react';
import { Bot, RefreshCw, Send, Sparkles, User as UserIcon } from 'lucide-react';
import { matchApi } from '../../services/api';

interface AskMatchPanelProps {
  matchId: string;
}

interface QAItem {
  id: string;
  question: string;
  answer?: string;
  error?: string;
  loading?: boolean;
}

const SUGGESTED_QUESTIONS = [
  'Who is the top scorer?',
  'What is the current score?',
  'What is the run rate?',
  'Who has taken the most wickets?',
  'How many boundaries have been scored?',
  'Who has the highest strike rate?',
];

export function AskMatchPanel({ matchId }: AskMatchPanelProps) {
  const [question, setQuestion] = useState('');
  const [history, setHistory] = useState<QAItem[]>([]);

  const askQuestion = async (qText: string) => {
    const clean = qText.trim();
    if (!clean) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setHistory((prev) => [...prev, { id, question: clean, loading: true }]);
    setQuestion('');

    try {
      const res = await matchApi.askMatch(matchId, clean);
      setHistory((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, answer: res.answer, loading: false } : item
        )
      );
    } catch (err: any) {
      const msg = err?.response?.data?.detail || 'Unable to query match assistant.';
      setHistory((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, error: msg, loading: false } : item
        )
      );
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    askQuestion(question);
  };

  return (
    <div className="card flex flex-col overflow-hidden">
      <div className="border-b border-slate-200 px-5 py-4 dark:border-navy-700">
        <h3 className="flex items-center gap-2 font-bold">
          <Sparkles className="h-4 w-4 text-pitch-500" />
          Ask the Match AI
        </h3>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Grounded strictly in verified live MongoDB match statistics.
        </p>
      </div>

      {/* Suggested prompts */}
      <div className="flex flex-wrap gap-2 border-b border-slate-100 bg-slate-50/70 px-5 py-3 dark:border-navy-800 dark:bg-navy-950/40">
        {SUGGESTED_QUESTIONS.map((sq) => (
          <button
            key={sq}
            type="button"
            onClick={() => askQuestion(sq)}
            className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition hover:border-pitch-500 hover:text-pitch-600 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-300 dark:hover:border-pitch-500 dark:hover:text-pitch-400"
          >
            {sq}
          </button>
        ))}
      </div>

      {/* Conversation history */}
      <div className="min-h-[260px] max-h-[420px] space-y-4 overflow-y-auto p-5">
        {history.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center text-center text-sm text-slate-500 dark:text-slate-400">
            <Bot className="mb-2 h-10 w-10 text-pitch-500/60" />
            <p className="font-medium">Ask any question about the live match!</p>
            <p className="mt-1 text-xs">
              Try clicking a suggested question above or type your own below.
            </p>
          </div>
        ) : (
          history.map((item) => (
            <div key={item.id} className="space-y-2 animate-fade-in">
              <div className="flex items-start justify-end gap-2">
                <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-pitch-600 px-3.5 py-2 text-sm text-white">
                  {item.question}
                </div>
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 dark:bg-navy-800">
                  <UserIcon className="h-3.5 w-3.5" />
                </span>
              </div>

              <div className="flex items-start gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-pitch-500/20 text-pitch-600 dark:text-pitch-400">
                  <Bot className="h-4 w-4" />
                </span>
                <div className="max-w-[85%] rounded-2xl rounded-tl-sm border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-navy-700 dark:bg-navy-950">
                  {item.loading ? (
                    <span className="inline-flex items-center gap-2 text-xs text-slate-500">
                      <span className="h-2 w-2 animate-bounce rounded-full bg-pitch-500" />
                      Analyzing verified match stats...
                    </span>
                  ) : item.error ? (
                    <div className="space-y-2 text-red-500">
                      <p className="text-xs">{item.error}</p>
                      <button
                        type="button"
                        onClick={() => askQuestion(item.question)}
                        className="inline-flex items-center gap-1 text-xs font-semibold underline"
                      >
                        <RefreshCw className="h-3 w-3" /> Retry
                      </button>
                    </div>
                  ) : (
                    <p className="leading-relaxed">{item.answer}</p>
                  )}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex gap-2 border-t border-slate-200 p-4 dark:border-navy-700"
      >
        <input
          type="text"
          aria-label="Ask the Match question"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={400}
          placeholder="Ask about top scorer, run rate, wickets, boundaries..."
          className="input-field"
        />
        <button type="submit" disabled={!question.trim()} className="btn-primary px-4">
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Ask</span>
        </button>
      </form>
    </div>
  );
}
