import { z } from 'zod';

const http = z.url({ protocol: /^https?$/ });
const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']),
    PORT: z.coerce.number().int().min(1).max(65535).default(8080),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    JWT_ACCESS_SECRET: z.string().trim().min(32),
    JWT_REFRESH_SECRET: z.string().trim().min(32),
    JWT_ACCESS_EXPIRY: z.string().regex(/^[1-9]\d*[smhd]$/),
    JWT_REFRESH_EXPIRY: z.string().regex(/^[1-9]\d*[smhd]$/),
    CORS_ORIGIN: http.refine((value) => URL.parse(value)?.origin === value),
    APP_BASE_URL: http,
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
