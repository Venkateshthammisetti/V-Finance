import { zodResolver } from '@hookform/resolvers/zod';
import { FirebaseError } from 'firebase/app';
import { GoogleAuthProvider, signInWithEmailAndPassword, signInWithPopup } from 'firebase/auth';
import { LockKeyhole } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate } from 'react-router';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { getFirebaseAuth } from '@/lib/firebase';
import { useAuthStore } from '@/stores/authStore';

const LoginSchema = z.object({
  email: z.email('Enter a valid email address'),
  password: z.string().min(6, 'Password has at least 6 characters'),
});
type LoginValues = z.infer<typeof LoginSchema>;

function messageFor(error: unknown): string {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Email or password is incorrect';
      case 'auth/too-many-requests':
        return 'Too many attempts. Wait a few minutes, then try again';
      case 'auth/popup-closed-by-user':
        return 'Google sign-in was closed before it finished';
      case 'auth/network-request-failed':
        return 'No connection. Check your network and try again';
    }
  }
  return 'Sign-in failed. Try again';
}

const fieldClass =
  'h-12 w-full rounded-xl border border-line bg-surface px-3.5 text-base text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none';

export function LoginPage() {
  const status = useAuthStore((s) => s.status);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({ resolver: zodResolver(LoginSchema) });

  if (status === 'signed-in' || status === 'demo') return <Navigate to="/" replace />;

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setFormError(null);
    const auth = getFirebaseAuth();
    if (!auth) return;
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
      setFormError(messageFor(error));
    }
  });

  const signInWithGoogle = async () => {
    setFormError(null);
    const auth = getFirebaseAuth();
    if (!auth) return;
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (error) {
      setFormError(messageFor(error));
    }
  };

  return (
    <main className="pt-safe grid min-h-dvh place-items-center bg-bg px-4 py-10">
      <div className="w-full max-w-sm">
        <span
          aria-hidden
          className="grid size-12 place-items-center rounded-2xl bg-navy text-xl font-bold text-navy-ink dark:bg-accent dark:text-accent-ink"
        >
          V
        </span>
        <h1 className="mt-6 text-[1.75rem] font-semibold tracking-[-0.025em]">Sign in to V-Finance</h1>
        <p className="mt-1 text-[0.9375rem] text-ink-3">Your accounts, goals and investments in one place.</p>

        <form className="mt-8 flex flex-col gap-4" onSubmit={(e) => void onSubmit(e)} noValidate>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink-2">Email</span>
            <input
              type="email"
              autoComplete="email"
              inputMode="email"
              className={fieldClass}
              aria-invalid={Boolean(errors.email)}
              {...register('email')}
            />
            {errors.email ? <span className="text-sm text-expense">{errors.email.message}</span> : null}
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink-2">Password</span>
            <input
              type="password"
              autoComplete="current-password"
              className={fieldClass}
              aria-invalid={Boolean(errors.password)}
              {...register('password')}
            />
            {errors.password ? <span className="text-sm text-expense">{errors.password.message}</span> : null}
          </label>

          {formError ? (
            <p role="alert" className="rounded-xl bg-surface-2 px-3.5 py-2.5 text-sm text-expense">
              {formError}
            </p>
          ) : null}

          <Button type="submit" size="lg" disabled={isSubmitting}>
            <LockKeyhole />
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </Button>
          <Button type="button" size="lg" variant="outline" onClick={() => void signInWithGoogle()}>
            Continue with Google
          </Button>
        </form>
      </div>
    </main>
  );
}
