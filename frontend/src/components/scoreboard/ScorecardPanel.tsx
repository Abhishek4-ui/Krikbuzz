import { useState } from 'react';
import type { InningsScorecard } from '../../types';

interface ScorecardPanelProps {
  scorecards: InningsScorecard[];
}

export function ScorecardPanel({ scorecards }: ScorecardPanelProps) {
  const [selectedIdx, setSelectedIdx] = useState(Math.max(0, scorecards.length - 1));

  if (!scorecards || scorecards.length === 0) {
    return (
      <div className="card p-6 text-center text-sm text-slate-500 dark:text-slate-400">
        No scorecard data available yet. Deliveries will populate automatically.
      </div>
    );
  }

  const safeIdx = Math.min(selectedIdx, scorecards.length - 1);
  const sc = scorecards[safeIdx];

  return (
    <div className="space-y-5">
      {scorecards.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {scorecards.map((inn, idx) => (
            <button
              key={inn.innings_number}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                idx === safeIdx
                  ? 'bg-pitch-600 text-white shadow-sm'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-300'
              }`}
            >
              {inn.batting_team} — {inn.total_runs}/{inn.wickets} ({inn.overs})
            </button>
          ))}
        </div>
      )}

      {/* Batting Table */}
      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-navy-700">
          <div>
            <h3 className="font-bold">{sc.batting_team} Batting</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Innings #{sc.innings_number} &bull; Status: {sc.status.replace('_', ' ')}
            </p>
          </div>
          <div className="font-mono text-sm font-bold text-pitch-600 dark:text-pitch-400">
            {sc.total_runs}/{sc.wickets} ({sc.overs} ov)
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-navy-800/70 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Batter</th>
                <th className="px-3 py-2.5">Dismissal</th>
                <th className="px-3 py-2.5 text-right">R</th>
                <th className="px-3 py-2.5 text-right">B</th>
                <th className="px-3 py-2.5 text-right">4s</th>
                <th className="px-3 py-2.5 text-right">6s</th>
                <th className="px-4 py-2.5 text-right">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {sc.batting.map((b) => (
                <tr key={b.name} className="hover:bg-slate-50/60 dark:hover:bg-navy-800/40">
                  <td className="px-4 py-2.5 font-semibold">
                    {b.name}
                    {b.name === sc.striker && !b.is_out && (
                      <span className="ml-1 text-pitch-500">*</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                    {b.dismissal}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold">{b.runs}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{b.balls}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{b.fours}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{b.sixes}</td>
                  <td className="px-4 py-2.5 text-right font-mono">{b.strike_rate.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid gap-2 border-t border-slate-200 bg-slate-50/70 px-5 py-3 text-xs sm:grid-cols-3 dark:border-navy-700 dark:bg-navy-800/40">
          <div>
            <span className="text-slate-500 dark:text-slate-400">Extras: </span>
            <strong>{sc.extras.total}</strong> (w {sc.extras.wides}, nb {sc.extras.noballs})
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Partnership: </span>
            <strong>
              {sc.current_partnership.runs} runs ({sc.current_partnership.balls} balls)
            </strong>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Run Rate: </span>
            <strong className="font-mono">{sc.run_rate.toFixed(2)}</strong>
          </div>
        </div>
      </div>

      {/* Bowling Table */}
      <div className="card overflow-hidden">
        <div className="border-b border-slate-200 px-5 py-3.5 dark:border-navy-700">
          <h3 className="font-bold">{sc.bowling_team} Bowling</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-navy-800/70 dark:text-slate-400">
              <tr>
                <th className="px-4 py-2.5">Bowler</th>
                <th className="px-3 py-2.5 text-right">O</th>
                <th className="px-3 py-2.5 text-right">M</th>
                <th className="px-3 py-2.5 text-right">R</th>
                <th className="px-3 py-2.5 text-right">W</th>
                <th className="px-4 py-2.5 text-right">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-navy-800">
              {sc.bowling.map((bw) => (
                <tr key={bw.name} className="hover:bg-slate-50/60 dark:hover:bg-navy-800/40">
                  <td className="px-4 py-2.5 font-semibold">
                    {bw.name}
                    {bw.name === sc.current_bowler && (
                      <span className="ml-1.5 rounded bg-pitch-500/15 px-1.5 py-0.5 text-[10px] font-bold text-pitch-600 dark:text-pitch-400">
                        BOWLING
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">{bw.overs}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{bw.maidens}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{bw.runs}</td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold text-pitch-600 dark:text-pitch-400">
                    {bw.wickets}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono">{bw.economy.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fall of Wickets & Yet to Bat */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="card p-4">
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Fall of Wickets
          </h4>
          {sc.fall_of_wickets.length === 0 ? (
            <p className="text-xs text-slate-500">No wickets have fallen yet.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {sc.fall_of_wickets.map((f) => (
                <span
                  key={f.wicket}
                  className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs dark:bg-navy-800"
                >
                  <strong>
                    {f.score}-{f.wicket}
                  </strong>{' '}
                  ({f.batsman}, {f.overs} ov)
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="card p-4">
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Yet to Bat
          </h4>
          {sc.remaining_batsmen.length === 0 ? (
            <p className="text-xs text-slate-500">All batters have batted.</p>
          ) : (
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {sc.remaining_batsmen.join(', ')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
