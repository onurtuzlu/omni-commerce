import { Global, Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { REDIS_CLIENT, RedisService } from './redis.service';

/**
 * Redis baglantisini saglayan global modul.
 * ioredis dahili olarak yeniden baglanmayi yonetir.
 */
@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (config: ConfigService): Redis => {
        const logger = new Logger('RedisClient');
        const client = new Redis({
          host: config.get<string>('REDIS_HOST', '127.0.0.1'),
          port: config.get<number>('REDIS_PORT', 6379),
          maxRetriesPerRequest: 2,
          retryStrategy: (times) => Math.min(times * 500, 5000),
        });
        client.on('error', (err) =>
          logger.warn(`Redis baglanti hatasi: ${err.message}`),
        );
        client.on('connect', () => logger.log('Redis baglandi'));
        return client;
      },
    },
    RedisService,
  ],
  exports: [RedisService],
})
export class RedisModule {}
