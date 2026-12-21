import { create } from 'zustand';

interface ThemeState {
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  initTheme: () => void;
}

function applyTheme(theme: 'dark' | 'light') {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  localStorage.setItem('krikbuzz_theme', theme);
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  theme: (localStorage.getItem('krikbuzz_theme') as 'dark' | 'light') || 'dark',
  initTheme: () => {
    const stored = (localStorage.getItem('krikbuzz_theme') as 'dark' | 'light') || 'dark';
    applyTheme(stored);
    set({ theme: stored });
  },
  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    set({ theme: next });
  },
}));
