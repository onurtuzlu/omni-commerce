import { Inject, Injectable } from '@nestjs/common';
import {
  collectDefaultMetrics,
  Counter,
  Histogram,
  Registry,
} from 'prom-client';
import { SERVICE_NAME } from './observability.tokens';

/**
 * Prometheus metrik kayit defteri (Dokuman 15 - Observability).
 * Her servis kendi Registry'sini tutar; default Node.js metrikleri
 * ve HTTP istek sayaci/histogrami toplanir.
 */
@Injectable()
export class MetricsService {
  private readonly registry: Registry;
  readonly httpRequestsTotal: Counter<string>;
  readonly httpRequestDuration: Histogram<string>;

  constructor(@Inject(SERVICE_NAME) serviceName: string) {
    this.registry = new Registry();
    this.registry.setDefaultLabels({ service: serviceName });
    collectDefaultMetrics({ register: this.registry });

    this.httpRequestsTotal = new Counter({
      name: 'http_requests_total',
      help: 'Toplam HTTP istek sayisi',
      labelNames: ['method', 'route', 'status'],
      registers: [this.registry],
    });

    this.httpRequestDuration = new Histogram({
      name: 'http_request_duration_seconds',
      help: 'HTTP istek suresi (saniye)',
      labelNames: ['method', 'route', 'status'],
      buckets: [0.01, 0.05, 0.1, 0.3, 0.5, 1, 2, 5],
      registers: [this.registry],
    });
  }

  /** Prometheus text formatinin content-type'i. */
  get contentType(): string {
    return this.registry.contentType;
  }

  /** Toplanan tum metrikleri Prometheus text formatinda dondurur. */
  metrics(): Promise<string> {
    return this.registry.metrics();
  }
}
