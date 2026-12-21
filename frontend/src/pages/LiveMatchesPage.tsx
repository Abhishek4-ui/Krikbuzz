import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, FileSpreadsheet, Radio, Search } from 'lucide-react';
import { matchApi } from '../services/api';
import { TeamBadge } from '../components/common/TeamBadge';
import { MatchCardSkeleton } from '../components/common/Skeleton';

export function LiveMatchesPage() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'live' | 'completed'>('all');

  const { data: matches, isLoading, isError, refetch } = useQuery({
    queryKey: ['matches'],
    queryFn: matchApi.listMatches,
    refetchInterval: 4000,
  });

  const filtered = (matches || []).filter((m) => {
    const matchesSearch =
      m.team_a.toLowerCase().includes(search.toLowerCase()) ||
      m.team_b.toLowerCase().includes(search.toLowerCase()) ||
      m.venue.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === 'all' || m.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-black tracking-tight">Live Matches</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Real-time scores streaming directly from Krikbuzz Live.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search matches"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search team or venue..."
              className="input-field pl-9 sm:w-56"
            />
          </div>

          <div className="flex rounded-xl border border-slate-200 bg-white p-1 text-xs dark:border-navy-700 dark:bg-navy-900">
            {(['all', 'live', 'completed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-3 py-1.5 font-semibold capitalize transition ${
                  statusFilter === st
                    ? 'bg-pitch-600 text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="grid gap-5 md:grid-cols-2">
          <MatchCardSkeleton />
          <MatchCardSkeleton />
        </div>
      ) : isError ? (
        <div className="card p-8 text-center">
          <p className="text-sm text-red-500">Failed to load live matches.</p>
          <button type="button" onClick={() => refetch()} className="btn-primary mt-4">
            Retry
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          No matches found matching your filter.
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {filtered.map((m) => (
            <div key={m.id} className="card flex flex-col justify-between p-6">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2.5 py-0.5 font-bold text-red-500">
                    <Radio className="h-3.5 w-3.5 animate-pulse" />
                    {m.status.toUpperCase()} &bull; {m.format}
                  </span>
                  <span className="text-slate-500 dark:text-slate-400">{m.venue}</span>
                </div>

                <div className="mt-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <TeamBadge shortName={m.team_a_short} />
                      <span className="font-bold">{m.team_a}</span>
                    </div>
                    {m.batting_team === m.team_a && (
                      <span className="font-mono text-xl font-black">
                        {m.score}/{m.wickets}{' '}
                        <span className="text-xs font-normal text-slate-500">({m.overs})</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <TeamBadge shortName={m.team_b_short} />
                      <span className="font-bold">{m.team_b}</span>
                    </div>
                    {m.batting_team === m.team_b && (
                      <span className="font-mono text-xl font-black">
                        {m.score}/{m.wickets}{' '}
                        <span className="text-xs font-normal text-slate-500">({m.overs})</span>
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>CRR: {m.run_rate.toFixed(2)}</span>
                  <span>&bull;</span>
                  <span>Innings #{m.current_innings}</span>
                  {m.target && (
                    <>
                      <span>&bull;</span>
                      <span>Target: {m.target}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4 dark:border-navy-800">
                <Link to={`/match/${m.id}`} className="btn-primary flex-1 text-xs">
                  Open Match Centre <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link to={`/match/${m.id}/scorecard`} className="btn-secondary text-xs">
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Scorecard
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
