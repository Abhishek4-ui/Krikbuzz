import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Clock, Lock, Target, Trophy } from 'lucide-react';
import { matchApi } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { useToastStore } from '../../store/toastStore';
import type { PredictionBucket } from '../../types';

interface PredictionPanelProps {
  matchId: string;
  currentInnings: number;
  upcomingOver: number;
  maxOvers: number;
  compact?: boolean;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; desc: string }> = [
  { value: '0-5', label: '0–5 Runs', desc: 'Tight over / wickets' },
  { value: '6-10', label: '6–10 Runs', desc: 'Steady rotation' },
  { value: '11+', label: '11+ Runs', desc: 'Big boundary over' },
];

export function PredictionPanel({
  matchId,
  currentInnings,
  upcomingOver,
  maxOvers,
  compact = false,
}: PredictionPanelProps) {
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket | null>(null);
  const { user } = useAuthStore();
  const { addToast } = useToastStore();
  const queryClient = useQueryClient();

  const { data: myData } = useQuery({
    queryKey: ['my-predictions', matchId],
    queryFn: () => matchApi.getMyPredictions(matchId),
    enabled: Boolean(user),
    refetchInterval: 8000,
  });

  const existingForUpcoming = myData?.predictions.find(
    (p) => p.innings === currentInnings && p.over === upcomingOver
  );

  const submitMutation = useMutation({
    mutationFn: (bucket: PredictionBucket) =>
      matchApi.submitPrediction(matchId, {
        innings: currentInnings,
        over: upcomingOver,
        bucket,
      }),
    onSuccess: () => {
      addToast('success', `Prediction locked in for Over ${upcomingOver}!`);
      setSelectedBucket(null);
      queryClient.invalidateQueries({ queryKey: ['my-predictions', matchId] });
      queryClient.invalidateQueries({ queryKey: ['leaderboard', matchId] });
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.detail || 'Could not submit prediction.';
      addToast('error', msg);
    },
  });

  const isOverAvailable = upcomingOver <= maxOvers;

  return (
    <div className="card space-y-4 p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 font-bold">
            <Target className="h-4 w-4 text-pitch-500" />
            Next-Over Prediction Quiz
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Free points only &bull; Exact = 10 pts, Adjacent = 3 pts
          </p>
        </div>
        {myData && (
          <span className="inline-flex items-center gap-1 rounded-full bg-pitch-500/15 px-2.5 py-1 font-mono text-xs font-bold text-pitch-600 dark:text-pitch-400">
            <Trophy className="h-3.5 w-3.5" />
            {myData.total_points} pts
          </span>
        )}
      </div>

      <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-navy-950/70">
        <div className="mb-3 flex items-center justify-between text-xs">
          <span className="font-semibold">
            Innings #{currentInnings} &bull; Over {upcomingOver}
          </span>
          {existingForUpcoming ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-pitch-500/20 px-2 py-0.5 font-semibold text-pitch-600 dark:text-pitch-400">
              {existingForUpcoming.status === 'locked' ? (
                <>
                  <Lock className="h-3 w-3" /> Locked
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3 w-3" /> Predicted ({existingForUpcoming.bucket})
                </>
              )}
            </span>
          ) : isOverAvailable ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 px-2 py-0.5 font-semibold text-sky-600 dark:text-sky-400">
              <Clock className="h-3 w-3" /> Open
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2 py-0.5 font-semibold text-slate-600 dark:bg-navy-800 dark:text-slate-400">
              <Lock className="h-3 w-3" /> Innings Ending
            </span>
          )}
        </div>

        {!user ? (
          <div className="py-3 text-center">
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Sign in to predict the next over and climb the leaderboard.
            </p>
            <Link to="/login" className="btn-primary mt-3 w-full py-2 text-xs">
              Login to Predict
            </Link>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              {BUCKETS.map((b) => {
                const isChosen =
                  existingForUpcoming?.bucket === b.value || selectedBucket === b.value;
                return (
                  <button
                    key={b.value}
                    type="button"
                    disabled={Boolean(existingForUpcoming) || !isOverAvailable || submitMutation.isPending}
                    onClick={() => setSelectedBucket(b.value)}
                    className={`rounded-xl border p-2.5 text-center transition ${
                      isChosen
                        ? 'border-pitch-500 bg-pitch-500/15 text-pitch-700 dark:text-pitch-300'
                        : 'border-slate-200 bg-white hover:border-pitch-400 dark:border-navy-700 dark:bg-navy-900'
                    } disabled:cursor-not-allowed disabled:opacity-60`}
                  >
                    <div className="font-mono text-sm font-extrabold">{b.label}</div>
                    {!compact && (
                      <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                        {b.desc}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {!existingForUpcoming && isOverAvailable && (
              <button
                type="button"
                disabled={!selectedBucket || submitMutation.isPending}
                onClick={() => selectedBucket && submitMutation.mutate(selectedBucket)}
                className="btn-primary mt-3 w-full py-2 text-xs"
              >
                {submitMutation.isPending
                  ? 'Submitting...'
                  : selectedBucket
                  ? `Submit ${selectedBucket} Runs for Over ${upcomingOver}`
                  : 'Select a run range'}
              </button>
            )}
          </>
        )}
      </div>

      {/* Prediction History */}
      {user && myData && myData.predictions.length > 0 && (
        <div>
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Recent Predictions
          </h4>
          <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
            {myData.predictions.slice(0, compact ? 5 : 20).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs dark:border-navy-800 dark:bg-navy-950/50"
              >
                <div>
                  <span className="font-semibold">
                    Inn {p.innings} &bull; Ov {p.over}
                  </span>
                  <span className="ml-2 font-mono text-slate-500 dark:text-slate-400">
                    Pick: <strong>{p.bucket}</strong>
                    {p.actual_runs !== null && ` (Actual: ${p.actual_runs})`}
                  </span>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
                    p.status === 'scored'
                      ? p.points === 10
                        ? 'bg-pitch-500/20 text-pitch-600 dark:text-pitch-400'
                        : p.points === 3
                        ? 'bg-amber-500/20 text-amber-600 dark:text-amber-300'
                        : 'bg-slate-200 text-slate-600 dark:bg-navy-800 dark:text-slate-400'
                      : p.status === 'locked'
                      ? 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
                      : p.status === 'cancelled'
                      ? 'bg-red-500/15 text-red-500'
                      : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                  }`}
                >
                  {p.status === 'scored' ? `+${p.points} pts` : p.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
