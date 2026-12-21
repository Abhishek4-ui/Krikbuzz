import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { LiveScoreboard } from '../src/components/scoreboard/LiveScoreboard';
import { LeaderboardPanel } from '../src/components/leaderboard/LeaderboardPanel';
import { LoginPage } from '../src/pages/LoginPage';
import { SignupPage } from '../src/pages/SignupPage';
import type { MatchSnapshot } from '../src/types';

const mockMatch: MatchSnapshot = {
  id: 'demo',
  team_a: 'Mumbai Mavericks',
  team_b: 'Bengaluru Blasters',
  team_a_short: 'MMV',
  team_b_short: 'BBL',
  format: 'T20',
  max_overs: 20,
  venue: 'Krikbuzz Arena',
  status: 'live',
  current_innings: 1,
  current_cycle: 1,
  current_sequence: 12,
  batting_team: 'Mumbai Mavericks',
  bowling_team: 'Bengaluru Blasters',
  score: 42,
  wickets: 1,
  legal_balls: 24,
  overs: '4.0',
  run_rate: 10.5,
  target: null,
  required_run_rate: null,
  result_summary: null,
  active_batsmen: [
    {
      name: 'Rohan Sharma',
      runs: 26,
      balls: 14,
      fours: 3,
      sixes: 1,
      strike_rate: 185.7,
      is_out: false,
      dismissal: 'not out',
      on_strike: true,
    },
  ],
  current_bowler: {
    name: 'Mohammed Qureshi',
    legal_balls: 12,
    overs: '2.0',
    maidens: 0,
    runs: 18,
    wickets: 1,
    economy: 9.0,
  },
  last_six: [],
  upcoming_prediction_over: 5,
  scorecards: [],
  innings_summaries: [],
};

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Krikbuzz Live Frontend Components', () => {
  it('renders live scoreboard with score, overs, batters, and connected badge', () => {
    render(
      <LiveScoreboard match={mockMatch} wsStatus="connected" lastSix={[]} />
    );
    expect(screen.getByTestId('live-score')).toHaveTextContent('42/1');
    expect(screen.getByTestId('ws-status')).toHaveTextContent('Connected');
    expect(screen.getByText('Mumbai Mavericks')).toBeInTheDocument();
    expect(screen.getByText(/Rohan Sharma/)).toBeInTheDocument();
  });

  it('renders leaderboard rankings and empty state properly', () => {
    const { rerender } = render(<LeaderboardPanel entries={[]} />);
    expect(screen.getByText(/Leaderboard is Wide Open/i)).toBeInTheDocument();

    rerender(
      <LeaderboardPanel
        entries={[
          {
            rank: 1,
            user_id: 'u1',
            user_name: 'Alice',
            total_points: 20,
            correct_predictions: 2,
            adjacent_predictions: 0,
            total_predictions: 2,
            scored_predictions: 2,
            accuracy: 100,
          },
        ]}
      />
    );
    expect(screen.getAllByText('Alice').length).toBeGreaterThan(0);
    expect(screen.getByText('20 pts')).toBeInTheDocument();
  });

  it('validates login form inputs before submitting', () => {
    render(wrap(<LoginPage />));
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/enter both your email and password/i);
  });

  it('validates signup password mismatch', () => {
    render(wrap(<SignupPage />));
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: 'Test Fan' } });
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: 'fan@test.com' } });
    fireEvent.change(screen.getByLabelText(/^password/i), { target: { value: 'StrongPassword123' } });
    fireEvent.change(screen.getByLabelText(/confirm password/i), { target: { value: 'Different123' } });
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/passwords do not match/i);
  });
});
