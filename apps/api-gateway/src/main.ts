import './otel'; // OTel izleme - diger importlardan once

import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { MicroserviceOptions } from '@nestjs/microservices';
import { Logger } from 'nestjs-pino';
import { buildKafkaOptions, KAFKA_GROUPS, parseBrokers } from '@app/common';
import { AppModule } from './app.module';

/**
 * API Gateway onyukleme.
 * Hibrit uygulama: HTTP (REST) + Kafka tuketici (siparis eventlari).
 */
async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));

  const config = app.get(ConfigService);
  const logger = app.get(Logger);

  app.enableCors();
  app.enableShutdownHooks();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // Kafka tuketici - Order Service'in yayinladigi eventlari dinler (Dokuman 14)
  app.connectMicroservice<MicroserviceOptions>(
    buildKafkaOptions({
      clientId: `${config.get<string>('KAFKA_CLIENT_ID', 'omni-commerce')}-gateway`,
      brokers: parseBrokers(config.get<string>('KAFKA_BROKERS')),
      groupId: KAFKA_GROUPS.GATEWAY,
    }),
  );

  await app.startAllMicroservices();

  const port = config.get<number>('API_GATEWAY_PORT', 3000);
  await app.listen(port);
  logger.log(`API Gateway calisiyor -> http://localhost:${port}`, 'Bootstrap');
}

void bootstrap();
