import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { InningsScorecard } from '../../types';

interface MatchChartsProps {
  scorecard?: InningsScorecard | null;
}

export function MatchCharts({ scorecard }: MatchChartsProps) {
  if (!scorecard || scorecard.overs_series.length === 0) {
    return (
      <div className="card p-6 text-center text-sm text-slate-500 dark:text-slate-400">
        Charts will appear as soon as the first over begins.
      </div>
    );
  }

  const battingChart = scorecard.batting.slice(0, 6).map((b) => ({
    name: b.name.split(' ')[0],
    runs: b.runs,
    strikeRate: Math.round(b.strike_rate),
  }));

  const bowlingChart = scorecard.bowling.slice(0, 6).map((bw) => ({
    name: bw.name.split(' ')[0],
    runs: bw.runs,
    wickets: bw.wickets,
  }));

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {/* Runs per Over */}
      <div className="card p-5">
        <h3 className="mb-4 text-sm font-bold">Runs Per Over</h3>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={scorecard.overs_series}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
              <XAxis dataKey="over" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Bar dataKey="runs" name="Runs" fill="#10b981" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Cumulative Runs */}
      <div className="card p-5">
        <h3 className="mb-4 text-sm font-bold">Cumulative Score Progression</h3>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={scorecard.overs_series}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
              <XAxis dataKey="over" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="cumulative_runs"
                name="Total Runs"
                stroke="#0ea5e9"
                fill="#0ea5e9"
                fillOpacity={0.2}
                strokeWidth={2.5}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Run Rate Trend */}
      <div className="card p-5">
        <h3 className="mb-4 text-sm font-bold">Run Rate Trend</h3>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={scorecard.overs_series}>
              <CartesianGrid strokeDasharray="3 3" stroke="#334155" opacity={0.25} />
              <XAxis dataKey="over" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Line
                type="monotone"
                dataKey="run_rate"
                name="Run Rate"
                stroke="#f59e0b"
                strokeWidth={2.5}
                dot={{ r: 3 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Batting & Bowling Performance */}
      <div className="card p-5">
        <h3 className="mb-4 text-sm font-bold">Top Batting &amp; Bowling Contributions</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={battingChart}>
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="runs" name="Batter Runs" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bowlingChart}>
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="wickets" name="Wickets" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
