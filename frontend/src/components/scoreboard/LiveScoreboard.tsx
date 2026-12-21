import { Radio, Sparkles, Wifi, WifiOff } from 'lucide-react';
import type { BallEvent, ConnectionStatus, InningsSummary, MatchSnapshot } from '../../types';
import { TeamBadge } from '../common/TeamBadge';

interface LiveScoreboardProps {
  match: MatchSnapshot;
  wsStatus: ConnectionStatus;
  lastSix: BallEvent[];
  latestSummary?: InningsSummary | null;
}

function getBallPillStyle(ball: BallEvent): string {
  if (ball.isWicket) return 'bg-red-600 text-white border-red-500';
  if (ball.extraType === 'wide' || ball.extraType === 'noball') {
    return 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40';
  }
  if (ball.batRuns === 6) return 'bg-pitch-600 text-white border-pitch-500';
  if (ball.batRuns === 4) return 'bg-sky-600 text-white border-sky-500';
  if (ball.runs === 0) return 'bg-slate-200 text-slate-700 dark:bg-navy-800 dark:text-slate-300 border-slate-300 dark:border-navy-700';
  return 'bg-pitch-500/15 text-pitch-700 dark:text-pitch-300 border-pitch-500/30';
}

function getBallLabel(ball: BallEvent): string {
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'wide') return 'Wd';
  if (ball.extraType === 'noball') return ball.batRuns ? `Nb+${ball.batRuns}` : 'Nb';
  return String(ball.runs);
}

export function LiveScoreboard({
  match,
  wsStatus,
  lastSix,
  latestSummary,
}: LiveScoreboardProps) {
  const battingShort =
    match.batting_team === match.team_a ? match.team_a_short : match.team_b_short;
  const bowlingShort =
    match.bowling_team === match.team_a ? match.team_a_short : match.team_b_short;

  return (
    <section
      aria-label="Live match scoreboard"
      className="overflow-hidden rounded-2xl border border-slate-200/80 bg-gradient-to-br from-navy-900 via-navy-900 to-navy-800 text-white shadow-lg dark:border-navy-700"
    >
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-3 text-xs">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/20 px-2.5 py-0.5 font-semibold text-red-300">
            <span className="h-2 w-2 rounded-full bg-red-400 animate-pulse-live" />
            LIVE
          </span>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 font-medium text-slate-200">
            {match.format} &bull; Innings #{match.current_innings}
          </span>
          <span className="hidden text-slate-400 sm:inline">{match.venue}</span>
        </div>

        <div className="flex items-center gap-2">
          <span
            data-testid="ws-status"
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-medium ${
              wsStatus === 'connected'
                ? 'bg-pitch-500/20 text-pitch-300'
                : wsStatus === 'reconnecting'
                ? 'bg-amber-500/20 text-amber-300'
                : 'bg-red-500/20 text-red-300'
            }`}
          >
            {wsStatus === 'connected' ? (
              <Wifi className="h-3.5 w-3.5" />
            ) : wsStatus === 'reconnecting' ? (
              <Radio className="h-3.5 w-3.5 animate-pulse" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" />
            )}
            {wsStatus === 'connected'
              ? 'Connected'
              : wsStatus === 'reconnecting'
              ? 'Reconnecting'
              : 'Offline'}
          </span>
        </div>
      </div>

      {/* Main score display */}
      <div className="grid gap-6 p-5 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <TeamBadge shortName={battingShort} size="lg" />
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-pitch-400">
                  Batting
                </p>
                <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">
                  {match.batting_team}
                </h1>
              </div>
            </div>

            <div className="text-right">
              <div
                data-testid="live-score"
                className="font-mono text-4xl font-black tracking-tight text-white sm:text-5xl"
              >
                {match.score}/{match.wickets}
              </div>
              <p className="mt-0.5 font-mono text-sm text-slate-300">
                Overs: <strong className="text-white">{match.overs}</strong> / {match.max_overs}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2 rounded-xl bg-white/5 px-3 py-1.5">
              <TeamBadge shortName={bowlingShort} size="sm" />
              <span className="text-slate-300">vs {match.bowling_team}</span>
            </div>
            <div className="rounded-xl bg-white/5 px-3 py-1.5 font-mono">
              CRR: <strong className="text-pitch-400">{match.run_rate.toFixed(2)}</strong>
            </div>
            {match.target !== null && (
              <div className="rounded-xl bg-amber-500/15 px-3 py-1.5 font-mono text-amber-200">
                Target: <strong>{match.target}</strong>
                {match.required_run_rate !== null && (
                  <> &bull; RRR: <strong>{match.required_run_rate.toFixed(2)}</strong></>
                )}
              </div>
            )}
          </div>

          {match.result_summary && (
            <p className="rounded-xl bg-pitch-500/15 px-3.5 py-2 text-xs font-medium text-pitch-200">
              {match.result_summary}
            </p>
          )}

          {/* Last 6 deliveries */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Last 6:
            </span>
            {lastSix.length === 0 ? (
              <span className="text-xs text-slate-400">Waiting for first delivery...</span>
            ) : (
              lastSix.map((b) => (
                <span
                  key={b.seq}
                  title={`Over ${b.over} • ${b.batsman || ''} vs ${b.bowler || ''}`}
                  className={`inline-flex h-7 min-w-[28px] items-center justify-center rounded-lg border px-2 font-mono text-xs font-bold ${getBallPillStyle(b)}`}
                >
                  {getBallLabel(b)}
                </span>
              ))
            )}
          </div>
        </div>

        {/* Active batsmen & current bowler */}
        <div className="grid gap-3 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1">
          <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Current Partnership &amp; Batters
            </p>
            <div className="space-y-2 text-sm">
              {match.active_batsmen.length === 0 ? (
                <p className="text-xs text-slate-400">No active batters</p>
              ) : (
                match.active_batsmen.map((bat) => (
                  <div
                    key={bat.name}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="truncate font-semibold">
                      {bat.name}
                      {bat.on_strike && (
                        <span className="ml-1.5 text-pitch-400" title="On strike">
                          *
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 font-mono text-xs text-slate-200">
                      <strong className="text-white">{bat.runs}</strong> ({bat.balls}) &bull; SR{' '}
                      {bat.strike_rate.toFixed(1)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/5 p-3.5">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Current Bowler
            </p>
            {match.current_bowler ? (
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate font-semibold">{match.current_bowler.name}</span>
                <span className="shrink-0 font-mono text-xs text-slate-200">
                  <strong className="text-white">
                    {match.current_bowler.wickets}/{match.current_bowler.runs}
                  </strong>{' '}
                  ({match.current_bowler.overs} ov) &bull; Econ{' '}
                  {match.current_bowler.economy.toFixed(2)}
                </span>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Waiting for bowler...</p>
            )}
          </div>
        </div>
      </div>

      {/* Latest AI Innings Summary banner (G2) */}
      {latestSummary && (
        <div className="border-t border-white/10 bg-pitch-900/40 px-5 py-3.5">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-pitch-300">
            <Sparkles className="h-4 w-4" />
            AI Innings #{latestSummary.innings} Summary ({latestSummary.batting_team}: {latestSummary.final_score})
          </div>
          <p className="mt-1 text-sm text-slate-100">{latestSummary.summary}</p>
          <ul className="mt-2 grid gap-1.5 text-xs text-slate-200 sm:grid-cols-3">
            {latestSummary.highlights.slice(0, 3).map((hl, idx) => (
              <li key={idx} className="rounded-lg bg-white/5 px-2.5 py-1.5">
                {hl}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
