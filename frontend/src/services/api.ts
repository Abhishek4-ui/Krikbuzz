import axios from 'axios';
import type {
  AdminStats,
  AuthResponse,
  BallEvent,
  ChatMessage,
  LeaderboardResponse,
  MatchSnapshot,
  MyPredictionsResponse,
  PredictionBucket,
  PredictionRecord,
  User,
} from '../types';

export const API_BASE_URL =
  import.meta.env.VITE_API_URL !== undefined
    ? import.meta.env.VITE_API_URL
    : 'http://localhost:8000';

export const WS_BASE_URL =
  import.meta.env.VITE_WS_URL || 'ws://localhost:8000/ws';

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('krikbuzz_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const url = error.config?.url || '';
      if (!url.includes('/api/auth/login') && !url.includes('/api/auth/signup')) {
        localStorage.removeItem('krikbuzz_token');
        localStorage.removeItem('krikbuzz_user');
      }
    }
    return Promise.reject(error);
  }
);

export const authApi = {
  signup: async (payload: { name: string; email: string; password: string }): Promise<AuthResponse> => {
    const { data } = await api.post<AuthResponse>('/api/auth/signup', payload);
    return data;
  },
  login: async (payload: { email: string; password: string }): Promise<AuthResponse> => {
    const { data } = await api.post<AuthResponse>('/api/auth/login', payload);
    return data;
  },
  me: async (): Promise<User> => {
    const { data } = await api.get<User>('/api/auth/me');
    return data;
  },
  logout: async (): Promise<void> => {
    await api.post('/api/auth/logout');
  },
};

export const matchApi = {
  listMatches: async (): Promise<MatchSnapshot[]> => {
    const { data } = await api.get<MatchSnapshot[]>('/api/matches');
    return data;
  },
  getMatch: async (matchId: string): Promise<MatchSnapshot> => {
    const { data } = await api.get<MatchSnapshot>(`/api/matches/${matchId}`);
    return data;
  },
  getBalls: async (matchId: string, since = 0): Promise<{ balls: BallEvent[] }> => {
    const { data } = await api.get<{ balls: BallEvent[] }>(
      `/api/matches/${matchId}/balls`,
      { params: { since } }
    );
    return data;
  },
  submitPrediction: async (
    matchId: string,
    payload: { innings: number; over: number; bucket: PredictionBucket }
  ): Promise<{ prediction: PredictionRecord }> => {
    const { data } = await api.post<{ prediction: PredictionRecord }>(
      `/api/matches/${matchId}/predictions`,
      payload
    );
    return data;
  },
  getMyPredictions: async (matchId: string): Promise<MyPredictionsResponse> => {
    const { data } = await api.get<MyPredictionsResponse>(
      `/api/matches/${matchId}/predictions/me`
    );
    return data;
  },
  getLeaderboard: async (matchId: string, page = 1): Promise<LeaderboardResponse> => {
    const { data } = await api.get<LeaderboardResponse>(
      `/api/matches/${matchId}/leaderboard`,
      { params: { page } }
    );
    return data;
  },
  getChatHistory: async (matchId: string): Promise<{ messages: ChatMessage[] }> => {
    const { data } = await api.get<{ messages: ChatMessage[] }>(
      `/api/matches/${matchId}/chat`
    );
    return data;
  },
  postChat: async (matchId: string, text: string): Promise<{ message: ChatMessage }> => {
    const { data } = await api.post<{ message: ChatMessage }>(
      `/api/matches/${matchId}/chat`,
      { text }
    );
    return data;
  },
  askMatch: async (matchId: string, question: string): Promise<{ answer: string }> => {
    const { data } = await api.post<{ answer: string }>(
      `/api/matches/${matchId}/ask`,
      { question }
    );
    return data;
  },
  simulateBall: async (matchId: string): Promise<{ status: string; ball: BallEvent }> => {
    const { data } = await api.post<{ status: string; ball: BallEvent }>(
      `/api/matches/${matchId}/simulate`
    );
    return data;
  },
};

export const adminApi = {
  getStats: async (): Promise<AdminStats> => {
    const { data } = await api.get<AdminStats>('/api/admin/stats');
    return data;
  },
};
