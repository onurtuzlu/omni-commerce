import './otel'; // OTel izleme - diger importlardan once

import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';

/**
 * Payment Service onyukleme.
 * Hibrit uygulama: TCP mikroservis (odeme uclari) + HTTP (health & /metrics).
 */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));

  const config = app.get(ConfigService);
  const logger = app.get(Logger);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.enableShutdownHooks();

  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.TCP,
    options: {
      host: '0.0.0.0',
      port: config.get<number>('PAYMENT_TCP_PORT', 4003),
    },
  });

  await app.startAllMicroservices();

  const httpPort = config.get<number>('PAYMENT_HTTP_PORT', 3003);
  await app.listen(httpPort);
  logger.log(
    `Payment Service -> TCP:${config.get<number>('PAYMENT_TCP_PORT', 4003)} | HTTP:${httpPort}`,
    'Bootstrap',
  );
}

void bootstrap();
