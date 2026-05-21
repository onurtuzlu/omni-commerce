import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiResponse } from '../dto';

/**
 * Transform Interceptor (Dokuman 3).
 * Basarili HTTP yanitlarini tek tip {@link ApiResponse} zarfina sarar.
 * RPC (TCP/Kafka) baglamlarinda ham veri korunur; aksi halde
 * servisler arasi veri akisi bozulur.
 */
@Injectable()
export class TransformInterceptor<T>
  implements NestInterceptor<T, ApiResponse<T> | T>
{
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse<T> | T> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();

    return next.handle().pipe(
      map((data: T) => ({
        success: true,
        statusCode: res.statusCode,
        data,
        path: req.originalUrl ?? req.url,
        timestamp: new Date().toISOString(),
      })),
    );
  }
}
