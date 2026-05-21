import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/** ioredis istemcisi DI token'i. */
export const REDIS_CLIENT = 'REDIS_CLIENT';

/**
 * Redis cache sarmalayicisi (Dokuman 2/4 - Caching).
 * Cache opsiyoneldir: Redis erisilemezse hatalar yutulur ve islem
 * cache-miss gibi davranir, boylece servis Redis'siz de calismaya devam eder.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  readonly defaultTtl: number;

  constructor(
    @Inject(REDIS_CLIENT) private readonly client: Redis,
    config: ConfigService,
  ) {
    this.defaultTtl = config.get<number>('REDIS_TTL', 30);
  }

  async get<T>(key: string): Promise<T | null> {
    try {
      const raw = await this.client.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch (err) {
      this.logger.warn(`Redis get hatasi (${key}): ${(err as Error).message}`);
      return null;
    }
  }

  async set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
    try {
      await this.client.set(
        key,
        JSON.stringify(value),
        'EX',
        ttlSeconds ?? this.defaultTtl,
      );
    } catch (err) {
      this.logger.warn(`Redis set hatasi (${key}): ${(err as Error).message}`);
    }
  }

  async del(key: string): Promise<void> {
    try {
      await this.client.del(key);
    } catch (err) {
      this.logger.warn(`Redis del hatasi (${key}): ${(err as Error).message}`);
    }
  }

  onModuleDestroy(): void {
    this.client.disconnect();
  }
}
