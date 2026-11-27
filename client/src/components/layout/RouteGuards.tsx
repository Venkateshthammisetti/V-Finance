import { Link, Navigate, Outlet } from 'react-router';
import { useAuthStore } from '@/stores/authStore';

/** Lets demo mode and signed-in users through; sends signed-out users to /login. */
export function RequireSession() {
  const status = useAuthStore((s) => s.status);
  if (status === 'loading') {
    return <div className="grid min-h-dvh place-items-center text-sm text-ink-3">Checking your session…</div>;
  }
  if (status === 'signed-out') return <Navigate to="/login" replace />;
  return <Outlet />;
}

export function NotFound() {
  return (
    <div className="flex flex-col items-start gap-3">
      <h1 className="text-2xl font-semibold">This page doesn't exist</h1>
      <Link to="/" className="text-accent underline underline-offset-4">
        Go to Home
      </Link>
    </div>
  );
}
