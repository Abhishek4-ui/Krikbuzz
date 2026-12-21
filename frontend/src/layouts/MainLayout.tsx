import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  Award,
  Home,
  LogOut,
  Menu,
  Moon,
  Radio,
  Shield,
  Sun,
  Target,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useThemeStore } from '../store/themeStore';
import { useToastStore } from '../store/toastStore';

export function MainLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, logout } = useAuthStore();
  const { theme, toggleTheme } = useThemeStore();
  const { addToast } = useToastStore();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    addToast('info', 'Signed out of Krikbuzz Live.');
    setMobileOpen(false);
    navigate('/');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
      isActive
        ? 'bg-pitch-500/15 text-pitch-600 dark:text-pitch-400'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-navy-800 dark:hover:text-white'
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-navy-950 dark:text-slate-100">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur dark:border-navy-800 dark:bg-navy-950/90">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              to="/"
              className="flex items-center gap-2.5 text-lg font-extrabold tracking-tight"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-pitch-500 to-pitch-700 text-white shadow-sm">
                <Activity className="h-5 w-5" />
              </span>
              <span>
                Krikbuzz <span className="text-pitch-500">Live</span>
              </span>
            </Link>

            <nav aria-label="Main navigation" className="hidden items-center gap-1 lg:flex">
              <NavLink to="/" end className={navLinkClass}>
                <Home className="h-4 w-4" />
                Home
              </NavLink>
              <NavLink to="/matches" className={navLinkClass}>
                <Radio className="h-4 w-4" />
                Live Matches
              </NavLink>
              <NavLink to="/predictions" className={navLinkClass}>
                <Target className="h-4 w-4" />
                Predictions
              </NavLink>
              <NavLink to="/leaderboard" className={navLinkClass}>
                <Award className="h-4 w-4" />
                Leaderboard
              </NavLink>
              {user?.role === 'admin' && (
                <NavLink to="/admin" className={navLinkClass}>
                  <Shield className="h-4 w-4" />
                  Admin
                </NavLink>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 dark:border-navy-700 dark:bg-navy-900 dark:text-slate-300 dark:hover:bg-navy-800"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="hidden items-center gap-2 lg:flex">
              {user ? (
                <>
                  <NavLink to="/profile" className={navLinkClass}>
                    <UserIcon className="h-4 w-4" />
                    <span className="max-w-[120px] truncate">{user.name}</span>
                  </NavLink>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="btn-secondary py-2"
                  >
                    <LogOut className="h-4 w-4" />
                    Logout
                  </button>
                </>
              ) : (
                <>
                  <Link to="/login" className="btn-secondary py-2">
                    Login
                  </Link>
                  <Link to="/signup" className="btn-primary py-2">
                    Sign Up
                  </Link>
                </>
              )}
            </div>

            <button
              type="button"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen((prev) => !prev)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 lg:hidden dark:border-navy-700 dark:bg-navy-900 dark:text-slate-200"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="border-t border-slate-200 bg-white px-4 py-4 lg:hidden dark:border-navy-800 dark:bg-navy-950">
            <div className="flex flex-col gap-1">
              <NavLink to="/" end onClick={() => setMobileOpen(false)} className={navLinkClass}>
                <Home className="h-4 w-4" /> Home
              </NavLink>
              <NavLink to="/matches" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                <Radio className="h-4 w-4" /> Live Matches
              </NavLink>
              <NavLink to="/predictions" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                <Target className="h-4 w-4" /> Predictions
              </NavLink>
              <NavLink to="/leaderboard" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                <Award className="h-4 w-4" /> Leaderboard
              </NavLink>
              {user?.role === 'admin' && (
                <NavLink to="/admin" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                  <Shield className="h-4 w-4" /> Admin Dashboard
                </NavLink>
              )}
              <div className="my-2 border-t border-slate-200 dark:border-navy-800" />
              {user ? (
                <>
                  <NavLink to="/profile" onClick={() => setMobileOpen(false)} className={navLinkClass}>
                    <UserIcon className="h-4 w-4" /> {user.name} ({user.role})
                  </NavLink>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="btn-secondary mt-1 w-full justify-start"
                  >
                    <LogOut className="h-4 w-4" /> Logout
                  </button>
                </>
              ) : (
                <div className="flex gap-2 pt-1">
                  <Link
                    to="/login"
                    onClick={() => setMobileOpen(false)}
                    className="btn-secondary flex-1"
                  >
                    Login
                  </Link>
                  <Link
                    to="/signup"
                    onClick={() => setMobileOpen(false)}
                    className="btn-primary flex-1"
                  >
                    Sign Up
                  </Link>
                </div>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200/80 bg-white/60 py-6 text-center text-xs text-slate-500 dark:border-navy-800 dark:bg-navy-950 dark:text-slate-400">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6">
          <span>
            <strong className="text-slate-700 dark:text-slate-200">Krikbuzz Live</strong> — AI-Powered Real-Time Cricket Match Centre
          </span>
          <span>Free points-only predictions &bull; No betting or wagering</span>
        </div>
      </footer>
    </div>
  );
}
