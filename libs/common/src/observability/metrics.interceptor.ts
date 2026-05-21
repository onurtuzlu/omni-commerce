import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { MetricsService } from './metrics.service';

/**
 * Her HTTP istegini Prometheus metriklerine isler:
 * - http_requests_total sayacini artirir
 * - http_request_duration_seconds histogramini kaydeder
 */
@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest();
    const stopTimer = this.metrics.httpRequestDuration.startTimer();

    const record = (): void => {
      const res = context.switchToHttp().getResponse();
      const labels = {
        method: req.method,
        route: req.route?.path ?? req.originalUrl ?? req.url ?? 'unknown',
        status: String(res.statusCode),
      };
      this.metrics.httpRequestsTotal.inc(labels);
      stopTimer(labels);
    };

    return next.handle().pipe(tap({ next: record, error: record }));
  }
}
