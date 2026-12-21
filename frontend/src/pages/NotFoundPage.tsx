import { Link } from 'react-router-dom';
import { Home } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <div className="card p-10">
        <p className="font-mono text-5xl font-black text-pitch-500">404</p>
        <h1 className="mt-3 text-xl font-bold">Page Not Found</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          That delivery went wide of the crease. Let&apos;s get you back to the live match!
        </p>
        <Link to="/" className="btn-primary mt-6">
          <Home className="h-4 w-4" /> Return Home
        </Link>
      </div>
    </div>
  );
}
