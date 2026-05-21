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
import { OrderClientsModule } from './clients.module';
import { HealthModule } from './health/health.module';
import { OrderItem } from './orders/entities/order-item.entity';
import { Order } from './orders/entities/order.entity';
import { OrdersModule } from './orders/orders.module';

/**
 * Order Service kok modulu - projenin kalbi (Saga Orchestration).
 * Kendi PostgreSQL veritabani (order_db).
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

    // order_db (Database per Service)
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        host: config.get<string>('POSTGRES_HOST', '127.0.0.1'),
        port: config.get<number>('POSTGRES_PORT', 5432),
        username: config.get<string>('POSTGRES_USER', 'omni'),
        password: config.get<string>('POSTGRES_PASSWORD', 'omni'),
        database: config.get<string>('ORDER_DB_NAME', 'order_db'),
        entities: [Order, OrderItem],
        synchronize: true,
        retryAttempts: 10,
        retryDelay: 3000,
      }),
    }),

    ObservabilityModule.forRoot('order-service'),
    OrderClientsModule,
    OrdersModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: LoggingInterceptor },
  ],
})
export class AppModule {}
