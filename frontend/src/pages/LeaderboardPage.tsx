import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { matchApi } from '../services/api';
import { LeaderboardPanel } from '../components/leaderboard/LeaderboardPanel';
import { MatchCardSkeleton } from '../components/common/Skeleton';

export function LeaderboardPage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['leaderboard', 'demo'],
    queryFn: () => matchApi.getLeaderboard('demo'),
    refetchInterval: 6000,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight">Live Fan Leaderboard</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Ranked by prediction points, exact hits, and overall accuracy.
          </p>
        </div>
        <button type="button" onClick={() => refetch()} className="btn-secondary text-xs">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {isLoading ? (
        <MatchCardSkeleton />
      ) : isError ? (
        <div className="card p-8 text-center">
          <p className="text-sm text-red-500">Failed to load leaderboard.</p>
          <button type="button" onClick={() => refetch()} className="btn-primary mt-4">
            Retry
          </button>
        </div>
      ) : (
        <LeaderboardPanel
          entries={data?.entries || []}
          currentUserRank={data?.current_user_rank}
        />
      )}
    </div>
  );
}
