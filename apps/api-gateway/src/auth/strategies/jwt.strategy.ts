import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

/** JWT govdesi: sub = userId */
interface JwtPayload {
  sub: number;
  email: string;
}

/**
 * Passport JWT stratejisi (Dokuman 5 - Authentication).
 * Authorization: Bearer <token> basligindan token cozer ve dogrular.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET', 'change-me'),
    });
  }

  /** Donen deger request.user'a yazilir. */
  validate(payload: JwtPayload): { userId: number; email: string } {
    if (!payload?.sub) {
      throw new UnauthorizedException('Gecersiz token');
    }
    return { userId: payload.sub, email: payload.email };
  }
}
