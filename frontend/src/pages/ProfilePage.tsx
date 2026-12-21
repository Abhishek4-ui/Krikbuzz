import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Award, Mail, Shield, Target, Trophy, User as UserIcon } from 'lucide-react';
import { matchApi } from '../services/api';
import { useAuthStore } from '../store/authStore';

export function ProfilePage() {
  const { user } = useAuthStore();

  const { data: predStats } = useQuery({
    queryKey: ['my-predictions', 'demo'],
    queryFn: () => matchApi.getMyPredictions('demo'),
    enabled: Boolean(user),
  });

  if (!user) return null;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="card flex flex-wrap items-center justify-between gap-4 p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-pitch-600 text-white">
            <UserIcon className="h-7 w-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-black">{user.name}</h1>
              <span className="rounded-full bg-pitch-500/15 px-2.5 py-0.5 text-xs font-bold uppercase text-pitch-600 dark:text-pitch-400">
                {user.role}
              </span>
            </div>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-slate-500 dark:text-slate-400">
              <Mail className="h-3.5 w-3.5" /> {user.email}
            </p>
          </div>
        </div>

        <div className="flex gap-2">
          <Link to="/match/demo" className="btn-primary text-xs">
            Live Match Centre
          </Link>
          {user.role === 'admin' && (
            <Link to="/admin" className="btn-secondary text-xs">
              <Shield className="h-4 w-4" /> Admin Dashboard
            </Link>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        {[
          { label: 'Total Points', value: predStats?.total_points ?? 0, icon: Trophy },
          { label: 'Predictions Made', value: predStats?.total_predictions ?? 0, icon: Target },
          { label: 'Exact Matches', value: predStats?.correct_predictions ?? 0, icon: Award },
          { label: 'Accuracy', value: `${(predStats?.accuracy ?? 0).toFixed(1)}%`, icon: Award },
        ].map((stat) => (
          <div key={stat.label} className="card p-5">
            <stat.icon className="mb-2 h-5 w-5 text-pitch-500" />
            <div className="font-mono text-2xl font-black">{stat.value}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{stat.label}</div>
          </div>
        ))}
      </div>

      <div className="card p-5">
        <h2 className="mb-4 font-bold">Prediction History</h2>
        {!predStats || predStats.predictions.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            You haven&apos;t made any over predictions yet.{' '}
            <Link to="/predictions" className="font-semibold text-pitch-500 underline">
              Play now
            </Link>
            .
          </p>
        ) : (
          <div className="space-y-2">
            {predStats.predictions.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-4 py-2.5 text-xs dark:border-navy-800 dark:bg-navy-950"
              >
                <div>
                  <span className="font-bold">
                    Innings #{p.innings} &bull; Over {p.over}
                  </span>
                  <span className="ml-3 text-slate-500 dark:text-slate-400">
                    Predicted: <strong className="font-mono">{p.bucket}</strong>
                    {p.actual_runs !== null && ` • Actual: ${p.actual_runs} (${p.actual_bucket})`}
                  </span>
                </div>
                <span className="font-mono font-bold text-pitch-600 dark:text-pitch-400">
                  {p.status === 'scored' ? `+${p.points} pts` : p.status.toUpperCase()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
