import { create } from 'zustand';
import type { User } from '../types';
import { authApi } from '../services/api';

interface AuthState {
  user: User | null;
  token: string | null;
  isHydrated: boolean;
  setAuth: (token: string, user: User) => void;
  logout: () => Promise<void>;
  hydrate: () => Promise<void>;
}

function loadStoredUser(): User | null {
  try {
    const raw = localStorage.getItem('krikbuzz_user');
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: loadStoredUser(),
  token: localStorage.getItem('krikbuzz_token'),
  isHydrated: false,

  setAuth: (token, user) => {
    localStorage.setItem('krikbuzz_token', token);
    localStorage.setItem('krikbuzz_user', JSON.stringify(user));
    set({ token, user, isHydrated: true });
  },

  logout: async () => {
    try {
      if (get().token) {
        await authApi.logout();
      }
    } catch {
      // Ignore logout errors if token already expired
    }
    localStorage.removeItem('krikbuzz_token');
    localStorage.removeItem('krikbuzz_user');
    set({ token: null, user: null });
  },

  hydrate: async () => {
    const token = localStorage.getItem('krikbuzz_token');
    if (!token) {
      set({ token: null, user: null, isHydrated: true });
      return;
    }
    try {
      const user = await authApi.me();
      localStorage.setItem('krikbuzz_user', JSON.stringify(user));
      set({ token, user, isHydrated: true });
    } catch {
      localStorage.removeItem('krikbuzz_token');
      localStorage.removeItem('krikbuzz_user');
      set({ token: null, user: null, isHydrated: true });
    }
  },
}));
