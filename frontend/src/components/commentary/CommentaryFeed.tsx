import { Sparkles } from 'lucide-react';
import type { BallEvent } from '../../types';

interface CommentaryFeedProps {
  balls: BallEvent[];
}

export function CommentaryFeed({ balls }: CommentaryFeedProps) {
  const ordered = [...balls].sort((a, b) => b.seq - a.seq);

  if (ordered.length === 0) {
    return (
      <div className="card p-8 text-center text-sm text-slate-500 dark:text-slate-400">
        Waiting for live ball-by-ball commentary...
      </div>
    );
  }

  return (
    <div className="card divide-y divide-slate-100 overflow-hidden dark:divide-navy-800">
      <div className="flex items-center justify-between px-5 py-3.5">
        <h3 className="flex items-center gap-2 font-bold">
          <Sparkles className="h-4 w-4 text-pitch-500" />
          Live AI Ball-by-Ball Commentary
        </h3>
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
          {ordered.length} deliveries
        </span>
      </div>

      <div className="max-h-[540px] divide-y divide-slate-100 overflow-y-auto dark:divide-navy-800">
        {ordered.map((ball) => (
          <article key={ball.seq} className="flex gap-3.5 px-5 py-3.5 animate-fade-in">
            <div className="flex flex-col items-center gap-1 pt-0.5">
              <span className="font-mono text-xs font-bold text-slate-500 dark:text-slate-400">
                {ball.overs}
              </span>
              <span
                className={`inline-flex h-7 w-7 items-center justify-center rounded-lg font-mono text-xs font-extrabold ${
                  ball.isWicket
                    ? 'bg-red-600 text-white'
                    : ball.batRuns === 6
                    ? 'bg-pitch-600 text-white'
                    : ball.batRuns === 4
                    ? 'bg-sky-600 text-white'
                    : ball.extraType
                    ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                    : 'bg-slate-100 text-slate-700 dark:bg-navy-800 dark:text-slate-200'
                }`}
              >
                {ball.isWicket
                  ? 'W'
                  : ball.extraType === 'wide'
                  ? 'Wd'
                  : ball.extraType === 'noball'
                  ? 'Nb'
                  : ball.runs}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>
                  <strong className="text-slate-800 dark:text-slate-200">
                    {ball.bowler || 'Bowler'}
                  </strong>{' '}
                  to{' '}
                  <strong className="text-slate-800 dark:text-slate-200">
                    {ball.batsman || 'Batter'}
                  </strong>
                </span>
                <span className="font-mono">
                  Seq #{ball.seq} &bull; {ball.score}/{ball.wickets}
                </span>
              </div>
              <p className="mt-1 text-sm leading-relaxed text-slate-800 dark:text-slate-100">
                {ball.commentary || 'Generating AI commentary...'}
              </p>
              {ball.commentarySource && ball.commentarySource !== 'pending' && (
                <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:bg-navy-800 dark:text-slate-400">
                  {ball.commentarySource === 'gemini' ? 'Gemini AI' : 'Deterministic Fallback'}
                </span>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
