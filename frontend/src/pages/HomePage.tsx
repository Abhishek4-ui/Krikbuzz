import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Award, Radio, Sparkles, Target, Zap } from 'lucide-react';
import { matchApi } from '../services/api';
import { TeamBadge } from '../components/common/TeamBadge';
import { MatchCardSkeleton } from '../components/common/Skeleton';
import { LeaderboardPanel } from '../components/leaderboard/LeaderboardPanel';
import { PredictionPanel } from '../components/predictions/PredictionPanel';
import type { MatchSnapshot } from '../types';

export function HomePage() {
  const {
    data: matches,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['matches'],
    queryFn: async () => {
      const res = await matchApi.listMatches();
      try {
        localStorage.setItem('krikbuzz_cached_matches', JSON.stringify(res));
      } catch {
        // ignore quota errors
      }
      return res;
    },
    initialData: () => {
      try {
        const raw = localStorage.getItem('krikbuzz_cached_matches');
        return raw ? (JSON.parse(raw) as MatchSnapshot[]) : undefined;
      } catch {
        return undefined;
      }
    },
    initialDataUpdatedAt: 0,
    refetchInterval: 4000,
  });

  const demoMatch = matches?.find((m) => m.id === 'demo') || matches?.[0];

  const { data: leaderboardData } = useQuery({
    queryKey: ['leaderboard', demoMatch?.id || 'demo'],
    queryFn: () => matchApi.getLeaderboard(demoMatch?.id || 'demo'),
    refetchInterval: 8000,
  });

  return (
    <div className="space-y-8">
      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-3xl border border-navy-700/80 bg-gradient-to-br from-navy-950 via-navy-900 to-pitch-900/80 p-6 text-white shadow-xl sm:p-10">
        <div className="relative z-10 grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-pitch-400/30 bg-pitch-500/15 px-3.5 py-1 text-xs font-semibold text-pitch-300">
              <Zap className="h-3.5 w-3.5" />
              Real-Time WebSocket Engine &bull; Gemini AI Insights
            </span>
            <h1 className="text-3xl font-black tracking-tight sm:text-5xl">
              Follow Every Ball. <br />
              <span className="text-pitch-400">Predict Every Over.</span>
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
              Krikbuzz Live brings sub-second ball-by-ball updates, AI-generated commentary,
              free next-over prediction quizzes, moderated fan chat, and grounded Ask-the-Match
              analytics in one unified match centre.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link to="/match/demo" className="btn-primary px-6 py-3">
                <Radio className="h-4 w-4" />
                Enter Live Match Centre
              </Link>
              <Link
                to="/predictions"
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-white/15"
              >
                <Target className="h-4 w-4" />
                Play Prediction Quiz
              </Link>
            </div>
          </div>

          {/* Live Demo Match Hero Card */}
          <div className="lg:col-span-5">
            {isLoading ? (
              <MatchCardSkeleton />
            ) : isError || !demoMatch ? (
              <div className="rounded-2xl border border-white/10 bg-navy-900/90 p-6 text-center">
                <p className="text-sm text-slate-300">Could not reach live match server.</p>
                <button
                  type="button"
                  onClick={() => refetch()}
                  className="btn-primary mt-4 text-xs"
                >
                  Retry Connection
                </button>
              </div>
            ) : (
              <div className="rounded-2xl border border-white/15 bg-navy-950/85 p-5 shadow-2xl backdrop-blur">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/20 px-2.5 py-0.5 font-bold text-red-300">
                    <span className="h-2 w-2 rounded-full bg-red-400 animate-pulse-live" />
                    LIVE &bull; {demoMatch.format}
                  </span>
                  <span className="font-mono text-slate-400">
                    Innings #{demoMatch.current_innings}
                  </span>
                </div>

                <div className="mt-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <TeamBadge shortName={demoMatch.team_a_short} />
                      <div>
                        <p className="font-bold">{demoMatch.team_a}</p>
                        <p className="text-[11px] text-slate-400">
                          {demoMatch.batting_team === demoMatch.team_a ? 'Batting' : 'Bowling'}
                        </p>
                      </div>
                    </div>
                    {demoMatch.batting_team === demoMatch.team_a && (
                      <div className="text-right font-mono">
                        <div className="text-2xl font-black text-white">
                          {demoMatch.score}/{demoMatch.wickets}
                        </div>
                        <div className="text-xs text-slate-400">{demoMatch.overs} ov</div>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <TeamBadge shortName={demoMatch.team_b_short} />
                      <div>
                        <p className="font-bold">{demoMatch.team_b}</p>
                        <p className="text-[11px] text-slate-400">
                          {demoMatch.batting_team === demoMatch.team_b ? 'Batting' : 'Bowling'}
                        </p>
                      </div>
                    </div>
                    {demoMatch.batting_team === demoMatch.team_b && (
                      <div className="text-right font-mono">
                        <div className="text-2xl font-black text-white">
                          {demoMatch.score}/{demoMatch.wickets}
                        </div>
                        <div className="text-xs text-slate-400">{demoMatch.overs} ov</div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4 text-xs text-slate-300">
                  <span>CRR: {demoMatch.run_rate.toFixed(2)}</span>
                  <Link
                    to={`/match/${demoMatch.id}`}
                    className="inline-flex items-center gap-1 font-bold text-pitch-400 hover:text-pitch-300"
                  >
                    View Match <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Prediction Quiz Preview + Leaderboard Preview */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          {demoMatch ? (
            <PredictionPanel
              matchId={demoMatch.id}
              currentInnings={demoMatch.current_innings}
              upcomingOver={demoMatch.upcoming_prediction_over}
              maxOvers={demoMatch.max_overs}
              compact
            />
          ) : (
            <MatchCardSkeleton />
          )}
        </div>

        <div className="space-y-4 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-extrabold">
              <Award className="h-5 w-5 text-pitch-500" />
              Live Fan Leaderboard
            </h2>
            <Link
              to="/leaderboard"
              className="inline-flex items-center gap-1 text-xs font-semibold text-pitch-600 hover:underline dark:text-pitch-400"
            >
              Full Leaderboard <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <LeaderboardPanel
            entries={leaderboardData?.entries || []}
            currentUserRank={leaderboardData?.current_user_rank}
            compact
          />
        </div>
      </section>

      {/* Feature Highlights */}
      <section className="grid gap-4 sm:grid-cols-3">
        {[
          {
            icon: Radio,
            title: 'Missed-Ball Recovery',
            desc: 'Lose signal? Reconnecting WebSockets automatically replay every missed delivery in exact sequence order.',
          },
          {
            icon: Sparkles,
            title: 'Grounded Gemini AI',
            desc: 'Async ball-by-ball commentary, 3-point innings summaries, and Ask the Match powered strictly by verified DB stats.',
          },
          {
            icon: Target,
            title: 'Free Over Predictions',
            desc: 'Pick 0–5, 6–10, or 11+ runs for the next over. Earn 10 pts for exact hits and 3 pts for adjacent buckets.',
          },
        ].map((f) => (
          <div key={f.title} className="card p-5">
            <f.icon className="mb-3 h-6 w-6 text-pitch-500" />
            <h3 className="font-bold">{f.title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {f.desc}
            </p>
          </div>
        ))}
      </section>
    </div>
  );
}
