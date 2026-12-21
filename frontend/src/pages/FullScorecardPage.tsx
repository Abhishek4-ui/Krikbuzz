import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { matchApi } from '../services/api';
import { ScorecardPanel } from '../components/scoreboard/ScorecardPanel';
import { MatchCharts } from '../components/scoreboard/MatchCharts';
import { MatchCardSkeleton } from '../components/common/Skeleton';

export function FullScorecardPage() {
  const { id = 'demo' } = useParams<{ id: string }>();

  const { data: match, isLoading, isError, refetch } = useQuery({
    queryKey: ['match', id],
    queryFn: () => matchApi.getMatch(id),
    refetchInterval: 5000,
  });

  if (isLoading) return <MatchCardSkeleton />;
  if (isError || !match) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm text-red-500">Could not load scorecard.</p>
        <button type="button" onClick={() => refetch()} className="btn-primary mt-4">
          Retry
        </button>
      </div>
    );
  }

  const currentSc = match.scorecards[match.scorecards.length - 1] || null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            to={`/match/${id}`}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-pitch-600 hover:underline dark:text-pitch-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Live Match Centre
          </Link>
          <h1 className="mt-1 text-2xl font-black tracking-tight">
            {match.team_a} vs {match.team_b} — Full Scorecard
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {match.format} &bull; {match.venue}
          </p>
        </div>
        <div className="rounded-2xl bg-navy-900 px-4 py-2 font-mono text-lg font-black text-white">
          {match.score}/{match.wickets} ({match.overs} ov)
        </div>
      </div>

      <ScorecardPanel scorecards={match.scorecards} />
      <MatchCharts scorecard={currentSc} />
    </div>
  );
}
