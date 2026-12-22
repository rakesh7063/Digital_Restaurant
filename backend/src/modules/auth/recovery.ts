import {
  BadRequestException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { randomBytes, createHash } from 'node:crypto';
import { hash, verify } from 'argon2';
import { Environment } from '../../config/env';
import { smtp } from '../../common/mail';
import { AuthRepository } from './repository';

const digest = (token: string) =>
  createHash('sha256').update(token).digest('hex');
@Injectable()
export class Recovery {
  constructor(
    private repo: AuthRepository,
    private events: EventEmitter2,
    @Inject('AUTH_ENV') private env: Environment,
  ) {}
  private configured() {
    const origin = new URL(this.env.APP_BASE_URL);
    return (
      !!this.env.SMTP_URL &&
      (origin.protocol === 'https:' ||
        (this.env.NODE_ENV !== 'production' &&
          ['127.0.0.1', 'localhost'].includes(origin.hostname)))
    );
  }
  request(email: string) {
    if (!this.configured()) throw new ServiceUnavailableException();
    // The public response never waits for account lookup or mail delivery.
    setImmediate(() => void this.send(email, false));
    return { accepted: true };
  }
  async send(raw: string, setup: boolean | 'staff') {
    if (!this.configured()) return false;
    const email = raw.trim().toLowerCase();
    try {
      const token = randomBytes(32).toString('base64url');
      const ok = await this.repo.setReset(
        email,
        digest(token),
        new Date(Date.now() + 30 * 60000),
      );
      if (!ok) return false;
      const link = new URL('/reset-password', this.env.APP_BASE_URL);
      link.hash = token;
      const title =
        setup === 'staff'
          ? 'Set up your restaurant staff password'
          : setup
            ? 'Set up your restaurant owner password'
            : 'Reset your Table service password';
      await smtp(this.env).sendMail({
        from: this.env.SMTP_FROM,
        to: email,
        subject: title,
        text: [
          title,
          '',
          link.href,
          '',
          'This private link expires in 30 minutes and works once. Never share it. If you did not expect this email, ignore it.',
        ].join('\n'),
      });
      return true;
    } catch {
      console.warn(
        'Password link could not be delivered. Check SMTP and database availability.',
      );
      return false;
    }
  }
  async consume(token: string, password: string) {
    const key = digest(token);
    const user = await this.repo.recovery(key);
    const invalid = () => new BadRequestException('Invalid or expired link');
    if (!user) throw invalid();
    if (await verify(user.passwordHash, password))
      throw new BadRequestException('Choose a different password.');
    if (!(await this.repo.replacePassword(user, key, await hash(password))))
      throw invalid();
    this.events.emit('auth.passwordChanged', {
      restaurantId: user.restaurantId,
      id: user.id,
    });
  }
}
