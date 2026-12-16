import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { ApiError, login } from '@/lib/api';
import { Button, Input } from '@/components/ui';
import { LoginLayout } from '@/layouts/Public';
const schema = z.object({
  email: z.string().trim().email('Enter a valid email address.').max(254),
  password: z.string().min(1, 'Enter your password.').max(256),
});
export default function Login() {
  const [visible, toggle] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });
  const submit = handleSubmit(async (data) => {
    try {
      await login(data);
    } catch (e) {
      setError('root', {
        message:
          e instanceof ApiError
            ? e.status === 401
              ? 'Email or password is incorrect.'
              : e.message
            : 'Could not save your session. Check browser storage permissions.',
      });
    }
  });
  return (
    <LoginLayout>
      <form className="w-full max-w-sm space-y-6" noValidate onSubmit={submit}>
        <div>
          <p className="mb-3 text-xs font-bold tracking-[.17em] text-accent uppercase">
            Staff access
          </p>
          <h1 className="text-4xl">Welcome back</h1>
          <p className="mt-3 text-muted">Sign in with your work account.</p>
        </div>
        <div className="space-y-2">
          <label htmlFor="email">Email address</label>
          <Input
            id="email"
            type="email"
            autoComplete="username"
            placeholder="you@restaurant.com"
            aria-invalid={!!errors.email}
            aria-describedby="email-error"
            {...register('email')}
          />
          <p
            id="email-error"
            className="text-sm text-red-800"
            aria-live="polite"
          >
            {errors.email?.message}
          </p>
        </div>
        <div className="space-y-2">
          <label htmlFor="password">Password</label>
          <div className="relative">
            <Input
              className="pr-14"
              id="password"
              type={visible ? 'text' : 'password'}
              autoComplete="current-password"
              aria-invalid={!!errors.password}
              aria-describedby="password-error"
              {...register('password')}
            />
            <Button
              className="absolute top-0 right-0 h-full"
              type="button"
              variant="ghost"
              aria-label={visible ? 'Hide password' : 'Show password'}
              onClick={() => toggle(!visible)}
            >
              {visible ? <EyeOff /> : <Eye />}
            </Button>
          </div>
          <p
            id="password-error"
            className="text-sm text-red-800"
            aria-live="polite"
          >
            {errors.password?.message}
          </p>
        </div>
        <Link
          className="block text-right text-sm font-semibold text-accent underline"
          to="/forgot-password"
        >
          Forgot password?
        </Link>
        {errors.root && (
          <p
            className="rounded-lg bg-red-50 p-3 text-sm text-red-800"
            role="alert"
          >
            {errors.root.message}
          </p>
        )}
        <Button className="min-h-12 w-full text-base" disabled={isSubmitting}>
          {isSubmitting ? 'Signing in…' : 'Sign in'}
          <ArrowRight />
        </Button>
        <p className="border-t border-border pt-5 text-sm text-muted">
          Need access? Ask your restaurant owner to set up your account.
        </p>
      </form>
    </LoginLayout>
  );
}
