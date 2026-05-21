import './otel'; // OTel izleme - diger importlardan once

import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions, Transport } from '@nestjs/microservices';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';

/**
 * Product Service onyukleme.
 * Hibrit uygulama: TCP mikroservis (is uclari) + HTTP (health & /metrics).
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

  // TCP mikroservis - Gateway ve Order Saga buradan cagirir
  app.connectMicroservice<MicroserviceOptions>({
    transport: Transport.TCP,
    options: {
      host: '0.0.0.0',
      port: config.get<number>('PRODUCT_TCP_PORT', 4001),
    },
  });

  await app.startAllMicroservices();

  const httpPort = config.get<number>('PRODUCT_HTTP_PORT', 3001);
  await app.listen(httpPort);
  logger.log(
    `Product Service -> TCP:${config.get<number>('PRODUCT_TCP_PORT', 4001)} | HTTP:${httpPort}`,
    'Bootstrap',
  );
}

void bootstrap();
