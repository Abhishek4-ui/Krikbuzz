import { Award, Medal, Trophy } from 'lucide-react';
import type { LeaderboardEntry } from '../../types';
import { useAuthStore } from '../../store/authStore';

interface LeaderboardPanelProps {
  entries: LeaderboardEntry[];
  currentUserRank?: LeaderboardEntry | null;
  compact?: boolean;
}

export function LeaderboardPanel({
  entries,
  currentUserRank,
  compact = false,
}: LeaderboardPanelProps) {
  const { user } = useAuthStore();

  if (entries.length === 0) {
    return (
      <div className="card p-8 text-center">
        <Trophy className="mx-auto mb-3 h-10 w-10 text-slate-300 dark:text-navy-700" />
        <h3 className="font-bold">Leaderboard is Wide Open</h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Submit a next-over prediction to claim the #1 spot!
        </p>
      </div>
    );
  }

  const displayed = compact ? entries.slice(0, 5) : entries;

  return (
    <div className="space-y-4">
      {!compact && entries.length >= 1 && (
        <div className="grid gap-3 sm:grid-cols-3">
          {entries.slice(0, 3).map((e) => (
            <div
              key={e.user_id}
              className={`card p-4 ${
                e.rank === 1
                  ? 'border-amber-400/60 bg-gradient-to-br from-amber-500/10 to-transparent'
                  : e.rank === 2
                  ? 'border-slate-400/50'
                  : 'border-amber-700/40'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-500">
                  {e.rank === 1 ? <Trophy className="h-4 w-4" /> : <Medal className="h-4 w-4" />}
                  Rank #{e.rank}
                </span>
                <span className="font-mono text-lg font-black text-pitch-600 dark:text-pitch-400">
                  {e.total_points} pts
                </span>
              </div>
              <p className="mt-2 truncate text-base font-bold">{e.user_name}</p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {e.correct_predictions}/{e.total_predictions} exact &bull; {e.accuracy.toFixed(1)}% accuracy
              </p>
            </div>
          ))}
        </div>
      )}

      {currentUserRank && (
        <div className="flex items-center justify-between rounded-2xl border border-pitch-500/40 bg-pitch-500/10 px-4 py-3 text-sm">
          <div className="flex items-center gap-2 font-semibold">
            <Award className="h-4 w-4 text-pitch-500" />
            Your Standing: Rank #{currentUserRank.rank}
          </div>
          <div className="font-mono font-bold text-pitch-600 dark:text-pitch-400">
            {currentUserRank.total_points} pts ({currentUserRank.accuracy.toFixed(1)}%)
          </div>
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-navy-800/70 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Rank</th>
                <th className="px-4 py-2.5">Fan</th>
                <th className="px-3 py-2.5 text-right">Points</th>
                <th className="px-3 py-2.5 text-right">Exact</th>
                {!compact && <th className="px-3 py-2.5 text-right">Total</th>}
                <th className="px-4 py-2.5 text-right">Accuracy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {displayed.map((entry) => {
                const isMe = user?.id === entry.user_id;
                return (
                  <tr
                    key={entry.user_id}
                    className={
                      isMe
                        ? 'bg-pitch-500/10 font-semibold'
                        : 'hover:bg-slate-50/70 dark:hover:bg-navy-800/40'
                    }
                  >
                    <td className="px-4 py-2.5 font-mono font-bold">#{entry.rank}</td>
                    <td className="px-4 py-2.5">
                      {entry.user_name}
                      {isMe && (
                        <span className="ml-2 rounded bg-pitch-500/20 px-1.5 py-0.5 text-[10px] font-bold text-pitch-600 dark:text-pitch-400">
                          YOU
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-pitch-600 dark:text-pitch-400">
                      {entry.total_points}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono">{entry.correct_predictions}</td>
                    {!compact && (
                      <td className="px-3 py-2.5 text-right font-mono">{entry.total_predictions}</td>
                    )}
                    <td className="px-4 py-2.5 text-right font-mono">{entry.accuracy.toFixed(1)}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
