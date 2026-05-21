import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

/**
 * Logging Interceptor (Dokuman 3).
 * Basarili HTTP isteklerini ve TCP mesajlarini sure bilgisiyle
 * ELK uyumlu JSON formatinda loglar.
 */
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('Request');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const start = Date.now();
    const type = context.getType();

    if (type === 'http') {
      const req = context.switchToHttp().getRequest();
      return next.handle().pipe(
        tap(() => {
          const res = context.switchToHttp().getResponse();
          this.logger.log(
            JSON.stringify({
              event: 'http_request',
              method: req.method,
              path: req.originalUrl ?? req.url,
              statusCode: res.statusCode,
              durationMs: Date.now() - start,
              userId: req.user?.userId ?? null,
            }),
          );
        }),
      );
    }

    if (type === 'rpc') {
      const rpc = context.switchToRpc();
      const rpcCtx = rpc.getContext();
      const pattern =
        typeof rpcCtx?.getPattern === 'function'
          ? rpcCtx.getPattern()
          : typeof rpcCtx?.getTopic === 'function'
            ? rpcCtx.getTopic()
            : 'unknown';
      return next.handle().pipe(
        tap(() => {
          this.logger.log(
            JSON.stringify({
              event: 'rpc_message',
              pattern,
              durationMs: Date.now() - start,
            }),
          );
        }),
      );
    }

    return next.handle();
  }
}
