import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LoggerModule } from 'nestjs-pino';
import {
  AllExceptionsFilter,
  LoggingInterceptor,
  ObservabilityModule,
  TransformInterceptor,
} from '@app/common';
import { AuthModule } from './auth/auth.module';
import { User } from './auth/entities/user.entity';
import { UserThrottlerGuard } from './auth/guards/user-throttler.guard';
import { GatewayClientsModule } from './clients.module';
import { EventsModule } from './events/events.module';
import { HealthModule } from './health/health.module';
import { OrdersModule } from './orders/orders.module';
import { ProductsModule } from './products/products.module';

/**
 * API Gateway kok modulu - tum dis isteklerin giris kapisi.
 * Auth, Rate Limiting, global filter/interceptor ve Observability burada baglanir.
 */
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),

    // ELK uyumlu yapilandirilmis JSON loglama (Dokuman 15)
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? 'info',
        autoLogging: true,
        messageKey: 'message',
        formatters: {
          level: (label: string) => ({ level: label }),
        },
      },
    }),

    // gateway_db - kullanici kayitlari (Database per Service)
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('POSTGRES_HOST', '127.0.0.1'),
        port: config.get<number>('POSTGRES_PORT', 5432),
        username: config.get<string>('POSTGRES_USER', 'omni'),
        password: config.get<string>('POSTGRES_PASSWORD', 'omni'),
        database: config.get<string>('GATEWAY_DB_NAME', 'gateway_db'),
        entities: [User],
        synchronize: true,
        retryAttempts: 10,
        retryDelay: 3000,
      }),
    }),

    // Rate Limiting (Dokuman 13)
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            ttl: config.get<number>('THROTTLE_TTL', 60000),
            limit: config.get<number>('THROTTLE_LIMIT', 20),
          },
        ],
      }),
    }),

    ObservabilityModule.forRoot('api-gateway'),
    GatewayClientsModule,
    AuthModule,
    ProductsModule,
    OrdersModule,
    EventsModule,
    HealthModule,
  ],
  providers: [
    // Kullanici bazli rate limit - tum route'lar icin global
    { provide: APP_GUARD, useClass: UserThrottlerGuard },
    // Tek tip hata formati
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    // Basarili istek loglama
    { provide: APP_INTERCEPTOR, useClass: LoggingInterceptor },
    // Tek tip basari yaniti zarfi
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
  ],
})
export class AppModule {}
