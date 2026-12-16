import { useState, useEffect, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { ApiError, request, reset } from '@/lib/api';
import { Button, Input } from '@/components/ui';
import { LoginLayout } from '@/layouts/Public';

export default function Recovery({ setting = false }: { setting?: boolean }) {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [token, setToken] = useState(hash.slice(1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (setting && hash) {
      setToken(hash.slice(1));
      navigate('/reset-password', { replace: true });
    }
  }, [hash, navigate, setting]);
  const invalid = setting && !/^[a-zA-Z0-9_-]{43}$/.test(token);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      if (setting) {
        const password = String(form.get('password'));
        if (!password.trim() || Array.from(password).length < 12)
          return setError(
            'Use at least 12 characters, including a non-space character.',
          );
        if (password !== form.get('confirm'))
          return setError('Passwords do not match.');
        await request('auth/reset-password', z.undefined(), 'POST', {
          token,
          password,
        });
        reset();
        setToken('');
      } else {
        await request(
          'auth/forgot-password',
          z.object({ accepted: z.literal(true) }),
          'POST',
          { email: String(form.get('email')).trim() },
        );
      }
      setDone(true);
    } catch (e) {
      setError(
        e instanceof ApiError
          ? e.status === 503
            ? 'Password email is unavailable. Contact your administrator.'
            : e.status === 400 && setting
              ? 'This link is invalid or expired, or the password was used previously. Choose a different password or request another link.'
              : e.message
          : 'Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <LoginLayout>
      <div className="w-full max-w-sm space-y-6">
        <p className="text-xs font-bold tracking-[.17em] text-accent uppercase">
          Staff access
        </p>
        <h1 className="text-4xl">
          {done
            ? setting
              ? 'Password saved'
              : 'Check your inbox'
            : setting
              ? 'Choose a password'
              : 'Forgot password?'}
        </h1>
        {done ? (
          <p role="status">
            {setting
              ? 'All previous sessions have ended. Sign in with your new password.'
              : 'If your account is active, you will receive a private link. It expires in 30 minutes. Check your spam folder too.'}
          </p>
        ) : invalid ? (
          <p role="alert">
            Open the original link in your email or request a new one.
          </p>
        ) : (
          <form className="space-y-4" onSubmit={submit}>
            {setting ? (
              <>
                <p className="text-muted">
                  Use at least 12 characters. Saving signs you out on all
                  devices.
                </p>
                <label className="block">
                  New password
                  <Input
                    required
                    name="password"
                    autoComplete="new-password"
                    type="password"
                    minLength={12}
                    maxLength={256}
                  />
                </label>
                <label className="block">
                  Confirm password
                  <Input
                    required
                    name="confirm"
                    autoComplete="new-password"
                    type="password"
                    maxLength={256}
                  />
                </label>
              </>
            ) : (
              <>
                <p className="text-muted">
                  Enter your work email to request a single-use password link.
                </p>
                <label className="block">
                  Email address
                  <Input
                    required
                    name="email"
                    type="email"
                    autoComplete="email"
                    maxLength={254}
                  />
                </label>
              </>
            )}
            {error && (
              <p
                role="alert"
                className="rounded-lg bg-red-50 p-3 text-sm text-red-800"
              >
                {error}
              </p>
            )}
            <Button className="min-h-12 w-full" disabled={busy}>
              {busy
                ? 'Please wait...'
                : setting
                  ? 'Save password'
                  : 'Email me a link'}
            </Button>
          </form>
        )}
        {setting && !done && (
          <Link className="block text-accent underline" to="/forgot-password">
            Request another link
          </Link>
        )}
        <Link className="block font-semibold text-accent underline" to="/login">
          Back to sign in
        </Link>
      </div>
    </LoginLayout>
  );
}
