import { ApiError, request } from '@/lib/api';
import { randomId } from '@/lib/randomId';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { useState, useRef } from 'react';
import { Card, Button, Input } from '@/components/ui';
import { Contact, email, wrap } from './Layout';
import { cn } from '@/lib/utils';

const text = z.string().trim().min(1, 'This field is required.').max(100);
const schema = z.object({
  name: text,
  restaurantName: text,
  city: text,
  contact: z
    .string()
    .trim()
    .max(254)
    .refine(
      (s) =>
        z.email().safeParse(s).success ||
        (/^\+?[\d ()-]+$/.test(s) && /^\d{7,15}$/.test(s.replace(/\D/g, ''))),
      'Enter a valid email address or phone number.',
    ),
  message: z.string().trim().max(400),
  consent: z
    .boolean()
    .refine(Boolean, 'Please agree to be contacted about the demo.'),
});
const fields = [
  ['name', 'Your name', 'name'],
  ['restaurantName', 'Restaurant name', 'organization'],
  ['contact', 'Phone or email', 'off'],
  ['city', 'City', 'address-level2'],
] as const;
export function draft(address: string, data: z.infer<typeof schema>) {
  const body = [
    'I would like a free Table service demo.',
    ...fields.map(([key, label]) => label + ' — ' + data[key]),
    data.message,
    'I agree to be contacted about this demo.',
  ]
    .filter(Boolean)
    .join('\r\n');
  return (
    'mailto:' +
    address +
    '?subject=Table%20service%20demo&body=' +
    encodeURIComponent(body)
  );
}
export default function Demo() {
  const [receipt, confirm] = useState('');
  const [failure, fail] = useState('');
  const last = useRef({ body: '', id: '' });
  const {
    register,
    getValues,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });
  return (
    <div className="bg-background">
      <div
        className={cn(
          wrap,
          'grid gap-8 py-12 lg:grid-cols-[2fr_3fr] lg:gap-16 lg:py-20',
        )}
      >
        <div className="space-y-5">
          <h1 className="text-4xl">Book a free demo</h1>
          <p className="leading-relaxed text-muted">
            Tell us about your restaurant. We’ll walk you through ordering,
            kitchen tickets and billing.
          </p>
          <p>
            Submit your details to request a walkthrough. We will use your phone
            number or email to arrange a time.
          </p>
          <Contact />
        </div>
        {receipt ? (
          <Card>
            <div role="status" className="space-y-3">
              <h2 className="text-2xl font-bold">Demo request received</h2>
              <p>
                Your details have been saved. Keep this reference for follow-up.
              </p>
              <p className="break-all font-mono">{receipt}</p>
              <Link className="underline" to="/">
                Back to home
              </Link>
            </div>
          </Card>
        ) : (
          <Card>
            <form
              className="grid gap-5 sm:grid-cols-2"
              noValidate
              onSubmit={handleSubmit(async (data) => {
                fail('');
                const body = JSON.stringify(data);
                if (last.current.body !== body)
                  last.current = { body, id: randomId() };
                const requestId = last.current.id;
                try {
                  const result = await request(
                    'public/demo-requests',
                    z.object({ id: z.literal(requestId) }),
                    'POST',
                    { ...data, requestId },
                  );
                  confirm(result.id);
                } catch (e) {
                  fail(
                    e instanceof ApiError && [400, 429].includes(e.status)
                      ? e.message
                      : 'We could not confirm receipt. Try again with the same details.',
                  );
                }
              })}
            >
              {fields.map(([key, label, auto]) => (
                <div key={key}>
                  <label htmlFor={key}>{label}</label>
                  <Input
                    className="mt-2"
                    id={key}
                    autoComplete={auto}
                    required
                    aria-invalid={!!errors[key]}
                    aria-describedby={key + '-error'}
                    {...register(key)}
                  />
                  <p
                    id={key + '-error'}
                    role="alert"
                    className="mt-1 text-sm text-red-800"
                  >
                    {errors[key]?.message}
                  </p>
                </div>
              ))}
              <label className="sm:col-span-2">
                Message (optional)
                <textarea
                  rows={3}
                  maxLength={400}
                  className="mt-2 block w-full rounded-xl border border-border p-3 text-base font-normal focus-visible:outline-accent"
                  {...register('message')}
                />
              </label>
              <div className="sm:col-span-2">
                <label className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    required
                    className="size-5 shrink-0 accent-accent"
                    aria-invalid={!!errors.consent}
                    aria-describedby="consent-error"
                    {...register('consent')}
                  />
                  I agree to be contacted about this demo.
                </label>
                <p
                  id="consent-error"
                  role="alert"
                  className="text-sm text-red-800"
                >
                  {errors.consent?.message}
                </p>
                <Link
                  to="/privacy"
                  target="_blank"
                  rel="noopener"
                  className="inline-flex min-h-11 items-center text-sm text-accent underline"
                >
                  Read the privacy notice
                </Link>
              </div>
              <Button disabled={isSubmitting} className="sm:col-span-2">
                <Mail />
                {isSubmitting ? 'Submitting...' : 'Request demo'}
              </Button>
              {failure && (
                <div className="sm:col-span-2" role="alert">
                  <p>{failure}</p>
                  {email && (
                    <a className="underline" href={draft(email, getValues())}>
                      Open email draft instead
                    </a>
                  )}
                </div>
              )}
            </form>
          </Card>
        )}
      </div>
    </div>
  );
}
