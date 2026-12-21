import { useQuery } from '@tanstack/react-query';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { matchApi } from '../services/api';
import { useAuthStore } from '../store/authStore';
import { PredictionPanel } from '../components/predictions/PredictionPanel';
import { MatchCardSkeleton } from '../components/common/Skeleton';

export function PredictionsPage() {
  const { user } = useAuthStore();

  const { data: match, isLoading } = useQuery({
    queryKey: ['match', 'demo'],
    queryFn: () => matchApi.getMatch('demo'),
    refetchInterval: 4000,
  });

  const { data: myPreds } = useQuery({
    queryKey: ['my-predictions', 'demo'],
    queryFn: () => matchApi.getMyPredictions('demo'),
    enabled: Boolean(user),
    refetchInterval: 6000,
  });

  if (isLoading || !match) return <MatchCardSkeleton />;

  const exact = myPreds?.correct_predictions || 0;
  const adjacent =
    myPreds?.predictions.filter((p) => p.status === 'scored' && p.points === 3).length || 0;
  const missed = Math.max((myPreds?.scored_predictions || 0) - exact - adjacent, 0);

  const accuracyData = [
    { name: 'Exact (10 pts)', value: exact, color: '#10b981' },
    { name: 'Adjacent (3 pts)', value: adjacent, color: '#f59e0b' },
    { name: 'Missed (0 pts)', value: missed, color: '#64748b' },
  ].filter((d) => d.value > 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight">Next-Over Prediction Quiz</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          100% free points-only cricket quiz. Lock your pick before the first delivery of the over!
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <PredictionPanel
            matchId={match.id}
            currentInnings={match.current_innings}
            upcomingOver={match.upcoming_prediction_over}
            maxOvers={match.max_overs}
          />
        </div>

        <div className="space-y-5 lg:col-span-5">
          <div className="card p-5">
            <h2 className="font-bold">Scoring Rules</h2>
            <ul className="mt-3 space-y-2 text-xs text-slate-600 dark:text-slate-300">
              <li className="flex items-center justify-between rounded-xl bg-pitch-500/10 px-3 py-2">
                <span>Exact Bucket Match</span>
                <strong className="font-mono text-pitch-600 dark:text-pitch-400">+10 pts</strong>
              </li>
              <li className="flex items-center justify-between rounded-xl bg-amber-500/10 px-3 py-2">
                <span>Adjacent Bucket</span>
                <strong className="font-mono text-amber-600 dark:text-amber-300">+3 pts</strong>
              </li>
              <li className="flex items-center justify-between rounded-xl bg-slate-100 px-3 py-2 dark:bg-navy-800">
                <span>Non-Adjacent Bucket</span>
                <strong className="font-mono">0 pts</strong>
              </li>
            </ul>
            <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
              Extras (wides &amp; no-balls) count toward the over total. Predictions lock on the
              first ball of the over and incomplete overs are cancelled.
            </p>
          </div>

          <div className="card p-5">
            <h2 className="mb-3 font-bold">Your Prediction Accuracy</h2>
            {accuracyData.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                Complete at least one predicted over to view your accuracy breakdown chart.
              </p>
            ) : (
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={accuracyData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={75}
                      paddingAngle={3}
                    >
                      {accuracyData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
