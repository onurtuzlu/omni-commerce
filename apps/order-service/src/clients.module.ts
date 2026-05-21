import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import {
  buildKafkaOptions,
  KAFKA_GROUPS,
  KAFKA_PRODUCER,
  parseBrokers,
  PAYMENT_SERVICE,
  PRODUCT_SERVICE,
} from '@app/common';

/**
 * Order Service'in disa baglantilari:
 * - PRODUCT_SERVICE / PAYMENT_SERVICE : Saga adimlari icin TCP (senkron)
 * - KAFKA_PRODUCER                    : siparis eventlari icin Kafka (asenkron)
 */
@Global()
@Module({
  imports: [
    ClientsModule.registerAsync([
      {
        name: PRODUCT_SERVICE,
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.TCP,
          options: {
            host: config.get<string>('PRODUCT_TCP_HOST', '127.0.0.1'),
            port: config.get<number>('PRODUCT_TCP_PORT', 4001),
          },
        }),
      },
      {
        name: PAYMENT_SERVICE,
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.TCP,
          options: {
            host: config.get<string>('PAYMENT_TCP_HOST', '127.0.0.1'),
            port: config.get<number>('PAYMENT_TCP_PORT', 4003),
          },
        }),
      },
      {
        name: KAFKA_PRODUCER,
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (config: ConfigService) =>
          buildKafkaOptions({
            clientId: `${config.get<string>('KAFKA_CLIENT_ID', 'omni-commerce')}-order-producer`,
            brokers: parseBrokers(config.get<string>('KAFKA_BROKERS')),
            groupId: KAFKA_GROUPS.ORDER,
          }),
      },
    ]),
  ],
  exports: [ClientsModule],
})
export class OrderClientsModule {}
