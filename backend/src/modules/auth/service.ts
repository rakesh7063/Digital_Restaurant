import {
  Injectable,
  Inject,
  UnauthorizedException,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomBytes, createHmac } from 'node:crypto';
import { hash, verify } from 'argon2';
import { Environment, seconds } from '../../config/env';
import { AuthRepository } from './repository';

@Injectable()
export class AuthService {
  private dummy = hash(randomBytes(32));
  constructor(
    private repo: AuthRepository,
    private jwt: JwtService,
    @Inject('AUTH_ENV') private env: Environment,
  ) {}
  private digest(token: string) {
    return createHmac('sha256', this.env.JWT_REFRESH_SECRET)
      .update(token)
      .digest('hex');
  }
  private issue(
    session: {
      id: string;
      restaurantId: string;
      userId: string;
      expiresAt: Date;
    },
    refreshToken: string,
  ) {
    const expiresIn = Math.min(
      seconds(this.env.JWT_ACCESS_EXPIRY),
      Math.floor((session.expiresAt.getTime() - Date.now()) / 1000),
    );
    if (expiresIn < 1) throw new UnauthorizedException();
    const accessToken = this.jwt.sign(
      { tid: session.restaurantId, sid: session.id },
      {
        subject: session.userId,
        issuer: 'restaurant-api',
        audience: 'staff',
        algorithm: 'HS256',
        expiresIn,
        jwtid: randomBytes(16).toString('hex'),
      },
    );
    return { accessToken, refreshToken, expiresIn, tokenType: 'Bearer' };
  }
  async login(email: string, password: string) {
    const user = await this.repo.credentials(email.trim().toLowerCase());
    const ok = await verify(user?.passwordHash ?? (await this.dummy), password);
    if (!user || !ok) throw new UnauthorizedException('Invalid credentials');
    const token = randomBytes(32).toString('base64url');
    const session = await this.repo.create(
      user.restaurantId,
      user.id,
      user.passwordHash,
      this.digest(token),
      new Date(Date.now() + 1000 * seconds(this.env.JWT_REFRESH_EXPIRY)),
    );
    return this.issue(session, token);
  }
  async refresh(previous: string) {
    const token = randomBytes(32).toString('base64url');
    return this.issue(
      await this.repo.rotate(this.digest(previous), this.digest(token)),
      token,
    );
  }
  logout(restaurantId: string, userId: string, sid: string) {
    return this.repo.revoke(restaurantId, userId, sid);
  }
  async profile(restaurantId: string, id: string) {
    const user = await this.repo.profile(restaurantId, id);
    if (!user) throw new NotFoundException();
    return {
      id: user.id,
      email: user.email,
      restaurantId: user.restaurantId,
      roles: user.roles.map((r) => r.role.name),
    };
  }
}
