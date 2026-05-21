import { DynamicModule, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { MetricsController } from './metrics.controller';
import { MetricsInterceptor } from './metrics.interceptor';
import { MetricsService } from './metrics.service';
import { SERVICE_NAME } from './observability.tokens';

/**
 * Observability modulu (Dokuman 15).
 * - GET /metrics endpoint'i (Prometheus)
 * - Tum HTTP isteklerini otomatik metriklestiren global interceptor
 *
 * Kullanim: `ObservabilityModule.forRoot('api-gateway')`
 */
@Module({})
export class ObservabilityModule {
  static forRoot(serviceName: string): DynamicModule {
    return {
      module: ObservabilityModule,
      global: true,
      controllers: [MetricsController],
      providers: [
        { provide: SERVICE_NAME, useValue: serviceName },
        MetricsService,
        { provide: APP_INTERCEPTOR, useClass: MetricsInterceptor },
      ],
      exports: [MetricsService],
    };
  }
}
