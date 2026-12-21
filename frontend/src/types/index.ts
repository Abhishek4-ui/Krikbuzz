export interface User {
  id: string;
  name: string;
  email: string;
  role: 'fan' | 'admin';
  created_at?: string | null;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface BallEvent {
  type?: 'ball';
  seq: number;
  matchId: string;
  innings: number;
  over: number;
  ballNumber?: number;
  batsman?: string;
  nonStriker?: string;
  bowler?: string;
  batRuns?: number;
  extras?: number;
  extraType?: string | null;
  runs: number;
  totalRuns?: number;
  isLegal: boolean;
  isWicket: boolean;
  dismissalType?: string | null;
  score: number;
  wickets: number;
  overs: string;
  commentary?: string | null;
  commentarySource?: string;
  createdAt?: string | null;
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strike_rate: number;
  is_out: boolean;
  dismissal: string;
  on_strike?: boolean;
}

export interface BowlerStats {
  name: string;
  legal_balls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
}

export interface OverSeriesPoint {
  over: number;
  runs: number;
  wickets: number;
  cumulative_runs: number;
  run_rate: number;
}

export interface InningsScorecard {
  innings_number: number;
  cycle: number;
  cycle_innings: number;
  batting_team: string;
  bowling_team: string;
  total_runs: number;
  wickets: number;
  legal_balls: number;
  overs: string;
  run_rate: number;
  target: number | null;
  status: string;
  extras: {
    wides: number;
    noballs: number;
    byes: number;
    legbyes: number;
    total: number;
  };
  fall_of_wickets: Array<{
    wicket: number;
    score: number;
    overs: string;
    batsman: string;
    dismissal: string;
  }>;
  current_partnership: {
    runs: number;
    balls: number;
  };
  striker: string | null;
  non_striker: string | null;
  current_bowler: string | null;
  batting: BatterStats[];
  bowling: BowlerStats[];
  remaining_batsmen: string[];
  fours_total: number;
  sixes_total: number;
  boundaries_total: number;
  overs_series: OverSeriesPoint[];
  last_six: BallEvent[];
}

export interface InningsSummary {
  id?: string;
  match_id?: string;
  innings: number;
  batting_team: string;
  bowling_team: string;
  final_score: string;
  summary: string;
  highlights: string[];
  top_scorer: { name: string; runs: number; balls: number };
  best_bowler: { name: string; wickets: number; runs: number; overs: string };
  source: string;
  created_at?: string | null;
}

export interface MatchSnapshot {
  id: string;
  team_a: string;
  team_b: string;
  team_a_short: string;
  team_b_short: string;
  format: string;
  max_overs: number;
  venue: string;
  status: string;
  current_innings: number;
  current_cycle: number;
  current_sequence: number;
  batting_team: string;
  bowling_team: string;
  score: number;
  wickets: number;
  legal_balls: number;
  overs: string;
  run_rate: number;
  target: number | null;
  required_run_rate: number | null;
  result_summary: string | null;
  active_batsmen: BatterStats[];
  current_bowler: BowlerStats | null;
  last_six: BallEvent[];
  upcoming_prediction_over: number;
  scorecards: InningsScorecard[];
  innings_summaries: InningsSummary[];
}

export type PredictionBucket = '0-5' | '6-10' | '11+';

export interface PredictionRecord {
  id: string;
  user_id: string;
  user_name: string;
  match_id: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  actual_runs: number | null;
  actual_bucket: string | null;
  points: number;
  status: 'open' | 'locked' | 'scored' | 'cancelled';
  created_at: string | null;
}

export interface MyPredictionsResponse {
  predictions: PredictionRecord[];
  total_points: number;
  total_predictions: number;
  scored_predictions: number;
  correct_predictions: number;
  accuracy: number;
}

export interface LeaderboardEntry {
  rank: number;
  user_id: string;
  user_name: string;
  total_points: number;
  correct_predictions: number;
  adjacent_predictions: number;
  total_predictions: number;
  scored_predictions: number;
  accuracy: number;
}

export interface LeaderboardResponse {
  match_id: string;
  entries: LeaderboardEntry[];
  leaderboard: LeaderboardEntry[];
  total: number;
  page: number;
  page_size: number;
  current_user_rank: LeaderboardEntry | null;
}

export interface ChatMessage {
  id: string;
  match_id: string;
  user_id: string;
  user_name: string;
  text: string;
  moderation_status: string;
  created_at: string | null;
}

export interface AdminStats {
  total_users: number;
  active_matches: number;
  total_deliveries: number;
  connected_ws_clients: number;
  total_predictions: number;
  approved_chat_messages: number;
  rejected_chat_messages: number;
  innings_summaries_count: number;
  ai_status: string;
  redis_status: string;
  database_status: string;
  database_transactions: boolean;
  backend_health: string;
  instance_id: string;
  simulator: {
    running: boolean;
    is_leader: boolean;
    deliveries_generated_this_instance: number;
    demo_sequence: number;
    demo_cycle: number;
    demo_innings: number;
  };
}

export type ConnectionStatus = 'connected' | 'reconnecting' | 'offline';
