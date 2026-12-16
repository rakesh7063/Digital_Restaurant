import { SMTPServer } from 'smtp-server';
export async function inbox() {
  const tokens = new Map<string, string>();
  const server = new SMTPServer({
    disabledCommands: ['AUTH', 'STARTTLS'],
    onData(stream, session, done) {
      let body = '';
      stream.on('data', (chunk) => {
        body += chunk.toString();
      });
      stream.on('end', () => {
        const token = body
          .replace(/=\r?\n/g, '')
          .match(/reset-password#([\w-]{43})/)?.[1];
        if (token) tokens.set(session.envelope.rcptTo[0].address, token);
        done();
      });
    },
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.server.address();
  if (!addr || typeof addr === 'string') throw Error('SMTP bind failed');
  return {
    settings: {
      SMTP_URL: 'smtp://127.0.0.1:' + addr.port,
      SMTP_FROM: 'test@example.com',
      DEMO_NOTIFY_TO: 'demo@example.com',
    },
    async next(email: string) {
      for (let i = 0; i < 100; i++) {
        const token = tokens.get(email);
        if (token) {
          tokens.delete(email);
          return token;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      throw Error('Missing private link');
    },
    close: () => new Promise<void>((resolve) => server.close(resolve)),
  };
}
