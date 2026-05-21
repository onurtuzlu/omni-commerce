import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from 'nestjs-pino';
import {
  AllExceptionsFilter,
  LoggingInterceptor,
  ObservabilityModule,
} from '@app/common';
import { HealthModule } from './health/health.module';
import { Product } from './products/entities/product.entity';
import { ProductsModule } from './products/products.module';
import { RedisModule } from './redis/redis.module';

/**
 * Product Service kok modulu.
 * Kendi PostgreSQL veritabani (product_db) + Redis cache.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),

    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? 'info',
        messageKey: 'message',
        formatters: { level: (label: string) => ({ level: label }) },
      },
    }),

    // product_db (Database per Service)
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('POSTGRES_HOST', '127.0.0.1'),
        port: config.get<number>('POSTGRES_PORT', 5432),
        username: config.get<string>('POSTGRES_USER', 'omni'),
        password: config.get<string>('POSTGRES_PASSWORD', 'omni'),
        database: config.get<string>('PRODUCT_DB_NAME', 'product_db'),
        entities: [Product],
        synchronize: true,
        retryAttempts: 10,
        retryDelay: 3000,
      }),
    }),

    ObservabilityModule.forRoot('product-service'),
    RedisModule,
    ProductsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: LoggingInterceptor },
  ],
})
export class AppModule {}
