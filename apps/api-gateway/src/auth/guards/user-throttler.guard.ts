import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Kullanici bazli Rate Limiting guard'i (Dokuman 13).
 *
 * Istek bir JWT tasiyorsa sinirlama kullanici kimligine gore yapilir
 * (token govdesindeki `sub`); aksi halde IP adresine gore. Boylece
 * login/register gibi anonim uclar IP bazli korunurken, oturum acmis
 * kullanicilar kendi kotalariyla sinirlanir.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const auth: unknown = req.headers?.authorization;
    if (typeof auth === 'string' && auth.startsWith('Bearer ')) {
      const payload = this.decodeJwtPayload(auth.slice(7));
      if (payload?.sub) {
        return `user:${payload.sub}`;
      }
    }
    return `ip:${req.ip ?? req.socket?.remoteAddress ?? 'unknown'}`;
  }

  /** Imza dogrulamadan sadece izleme anahtari icin payload cozer. */
  private decodeJwtPayload(token: string): { sub?: string | number } | null {
    try {
      const segment = token.split('.')[1];
      if (!segment) {
        return null;
      }
      const json = Buffer.from(segment, 'base64url').toString('utf8');
      return JSON.parse(json);
    } catch {
      return null;
    }
  }
}
