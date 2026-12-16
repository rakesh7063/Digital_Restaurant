import { z } from 'zod';

const http = z.url({ protocol: /^https?$/ });
export function seconds(value: string) {
  return (
    Number(value.slice(0, -1)) *
    { s: 1, m: 60, h: 3600, d: 86400 }[value.slice(-1)]!
  );
}
const duration = z.string().regex(/^[1-9]\d*[smhd]$/);
const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']),
    TRUST_INGRESS: z.enum(['0', '1']).default('0'),
    PORT: z.coerce.number().int().min(1).max(65535).default(8080),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    JWT_ACCESS_SECRET: z.string().trim().min(32),
    JWT_REFRESH_SECRET: z.string().trim().min(32),
    JWT_ACCESS_EXPIRY: duration.refine((v) => seconds(v) <= 86400),
    JWT_REFRESH_EXPIRY: duration.refine(
      (v) => seconds(v) >= 2 && seconds(v) <= 31536000,
    ),
    CORS_ORIGIN: http.refine((value) => URL.parse(value)?.origin === value),
    APP_BASE_URL: http,
    SMTP_URL: z
      .union([z.literal(''), z.url({ protocol: /^smtps?$/ })])
      .optional(),
    SMTP_FROM: z.union([z.literal(''), z.email()]).optional(),
    DEMO_NOTIFY_TO: z.union([z.literal(''), z.email()]).optional(),
    LOG_LEVEL: z.enum([
      'silent',
      'fatal',
      'error',
      'warn',
      'info',
      'debug',
      'trace',
    ]),
  })
  .refine(
    (e) => {
      if (!e.SMTP_URL) return !e.SMTP_FROM && !e.DEMO_NOTIFY_TO;
      const url = new URL(e.SMTP_URL);
      return (
        !!e.SMTP_FROM &&
        !!e.DEMO_NOTIFY_TO &&
        !!url.hostname &&
        !url.search &&
        !url.hash &&
        (e.NODE_ENV === 'test' || (!!url.username && !!url.password))
      );
    },
    { path: ['SMTP_URL'] },
  )
  .refine((e) => e.JWT_ACCESS_SECRET !== e.JWT_REFRESH_SECRET, {
    path: ['JWT_REFRESH_SECRET'],
  });

export type Environment = z.infer<typeof schema>;
export function validate(input: NodeJS.ProcessEnv): Environment {
  const result = schema.safeParse(input);
  if (!result.success)
    throw new Error(
      'Invalid configuration ' +
        result.error.issues.map((i) => i.path.join('.')).join(', '),
    );
  return result.data;
}
