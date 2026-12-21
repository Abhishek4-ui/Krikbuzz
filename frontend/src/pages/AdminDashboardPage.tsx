import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Bot,
  Database,
  MessageSquare,
  Play,
  Radio,
  RefreshCw,
  Server,
  Shield,
  Target,
  Users,
} from 'lucide-react';
import { adminApi, matchApi } from '../services/api';
import { useToastStore } from '../store/toastStore';
import { MatchCardSkeleton } from '../components/common/Skeleton';

export function AdminDashboardPage() {
  const { addToast } = useToastStore();
  const queryClient = useQueryClient();

  const { data: stats, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-stats'],
    queryFn: adminApi.getStats,
    refetchInterval: 4000,
  });

  const simulateMutation = useMutation({
    mutationFn: () => matchApi.simulateBall('demo'),
    onSuccess: (res) => {
      addToast(
        'success',
        `Simulated delivery Seq #${res.ball.seq}: ${res.ball.score}/${res.ball.wickets} (${res.ball.overs} ov)`
      );
      queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
      queryClient.invalidateQueries({ queryKey: ['match', 'demo'] });
    },
    onError: (err: any) => {
      addToast('error', err?.response?.data?.detail || 'Simulation failed.');
    },
  });

  if (isLoading) return <MatchCardSkeleton />;
  if (isError || !stats) {
    return (
      <div className="card p-8 text-center">
        <p className="text-sm text-red-500">Failed to fetch admin dashboard metrics.</p>
        <button type="button" onClick={() => refetch()} className="btn-primary mt-4">
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-pitch-500/15 px-3 py-1 text-xs font-bold text-pitch-600 dark:text-pitch-400">
            <Shield className="h-3.5 w-3.5" />
            Administrator Control Centre
          </span>
          <h1 className="mt-2 text-2xl font-black tracking-tight">System &amp; Simulator Dashboard</h1>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => refetch()}
            className="btn-secondary text-xs"
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
          <button
            type="button"
            disabled={simulateMutation.isPending}
            onClick={() => simulateMutation.mutate()}
            className="btn-primary text-xs"
          >
            <Play className="h-4 w-4" />
            {simulateMutation.isPending ? 'Simulating...' : 'Simulate One Delivery'}
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Registered Users', value: stats.total_users, icon: Users },
          { label: 'Active Matches', value: stats.active_matches, icon: Radio },
          { label: 'Stored Deliveries', value: stats.total_deliveries, icon: Activity },
          { label: 'Live WS Clients', value: stats.connected_ws_clients, icon: Server },
          { label: 'Total Predictions', value: stats.total_predictions, icon: Target },
          { label: 'Approved Chat', value: stats.approved_chat_messages, icon: MessageSquare },
          { label: 'Rejected Chat (Moderation)', value: stats.rejected_chat_messages, icon: Shield },
          { label: 'AI Innings Summaries', value: stats.innings_summaries_count, icon: Bot },
        ].map((kpi) => (
          <div key={kpi.label} className="card p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {kpi.label}
              </span>
              <kpi.icon className="h-4 w-4 text-pitch-500" />
            </div>
            <div className="mt-2 font-mono text-2xl font-black">{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* Infrastructure Health & Simulator State */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card space-y-3 p-5">
          <h2 className="flex items-center gap-2 font-bold">
            <Database className="h-4 w-4 text-pitch-500" />
            Infrastructure Health
          </h2>
          <dl className="divide-y divide-slate-100 text-sm dark:divide-navy-800">
            {[
              ['Backend Health', stats.backend_health.toUpperCase()],
              ['MongoDB Status', stats.database_status],
              ['MongoDB Transactions', stats.database_transactions ? 'Replica Set Enabled' : 'Atomic Standalone Mode'],
              ['Redis Pub/Sub Status', stats.redis_status],
              ['Gemini AI Service', stats.ai_status],
              ['Server Instance ID', stats.instance_id],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
                <dd className="font-mono text-xs font-bold">{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="card space-y-3 p-5">
          <h2 className="flex items-center gap-2 font-bold">
            <Activity className="h-4 w-4 text-pitch-500" />
            Always-Live Simulator State (demo)
          </h2>
          <dl className="divide-y divide-slate-100 text-sm dark:divide-navy-800">
            {[
              ['Loop Running', stats.simulator.running ? 'ACTIVE' : 'STOPPED'],
              ['Leader Lock Holder', stats.simulator.is_leader ? 'YES (Leader)' : 'Standby Follower'],
              ['Current Sequence (seq)', `#${stats.simulator.demo_sequence}`],
              ['Current Match Cycle', `Cycle #${stats.simulator.demo_cycle}`],
              ['Current Innings ID', `Innings #${stats.simulator.demo_innings}`],
              ['Generated by This Node', String(stats.simulator.deliveries_generated_this_instance)],
            ].map(([k, v]) => (
              <div key={k} className="flex items-center justify-between py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">{k}</dt>
                <dd className="font-mono text-xs font-bold">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </div>
  );
}
