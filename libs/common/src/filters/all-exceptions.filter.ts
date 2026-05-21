import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { Request, Response } from 'express';
import { Observable, throwError } from 'rxjs';
import { ApiResponse } from '../dto';

interface NormalizedError {
  statusCode: number;
  message: string | string[];
  error: string;
}

/**
 * Global Exception Filter (Dokuman 2-3).
 *
 * Tek filtre hem HTTP hem de RPC (TCP/Kafka) baglamlarini ele alir:
 * - HTTP   : hatayi tek tip {@link ApiResponse} govdesiyle yanitlar.
 * - RPC    : hatayi normalize edip cagiran servise geri firlatir,
 *            boylece Gateway nihai HTTP yanitini uretebilir.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void | Observable<never> {
    const normalized = this.normalize(exception);

    if (host.getType() === 'rpc') {
      this.logger.error(
        JSON.stringify({ event: 'rpc_error', ...normalized }),
      );
      return throwError(() => normalized);
    }

    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const body: ApiResponse = {
      success: false,
      statusCode: normalized.statusCode,
      message: normalized.message,
      error: normalized.error,
      path: request?.url,
      timestamp: new Date().toISOString(),
    };

    this.logger.error(
      JSON.stringify({
        event: 'request_error',
        method: request?.method,
        path: request?.url,
        ...normalized,
      }),
    );

    response.status(normalized.statusCode).json(body);
  }

  /** Her tur hatayi { statusCode, message, error } formatina indirger. */
  private normalize(exception: unknown): NormalizedError {
    if (exception instanceof HttpException) {
      const res = exception.getResponse();
      if (typeof res === 'string') {
        return {
          statusCode: exception.getStatus(),
          message: res,
          error: exception.name,
        };
      }
      const payload = res as Record<string, unknown>;
      return {
        statusCode: exception.getStatus(),
        message:
          (payload.message as string | string[]) ?? exception.message,
        error: (payload.error as string) ?? exception.name,
      };
    }

    if (exception instanceof RpcException) {
      const err = exception.getError();
      if (typeof err === 'object' && err !== null) {
        return this.fromRemote(err as Record<string, unknown>, 'RpcException');
      }
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        message: String(err),
        error: 'RpcException',
      };
    }

    // ClientProxy uzerinden gelen serilestirilmis uzak servis hatasi
    if (this.isRemoteError(exception)) {
      return this.fromRemote(
        exception as Record<string, unknown>,
        'MicroserviceError',
        HttpStatus.BAD_GATEWAY,
      );
    }

    if (exception instanceof Error) {
      return {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        message: exception.message,
        error: exception.name,
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Beklenmeyen bir hata olustu',
      error: 'InternalServerError',
    };
  }

  private fromRemote(
    payload: Record<string, unknown>,
    fallbackError: string,
    fallbackStatus: number = HttpStatus.BAD_REQUEST,
  ): NormalizedError {
    const code = payload.statusCode ?? payload.status;
    return {
      statusCode: typeof code === 'number' ? code : fallbackStatus,
      message: (payload.message as string | string[]) ?? 'Servis hatasi',
      error: (payload.error as string) ?? fallbackError,
    };
  }

  private isRemoteError(value: unknown): boolean {
    return (
      typeof value === 'object' &&
      value !== null &&
      'message' in value &&
      ('statusCode' in value || 'status' in value)
    );
  }
}
