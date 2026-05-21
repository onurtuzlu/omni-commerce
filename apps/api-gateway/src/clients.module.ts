import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ClientsModule, Transport } from '@nestjs/microservices';
import { ORDER_SERVICE, PRODUCT_SERVICE } from '@app/common';

/**
 * Gateway -> mikroservis TCP istemcileri (Dokuman 11/15 - senkron iletisim).
 * @Global oldugu icin tum controller'lar bu istemcileri enjekte edebilir.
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
        name: ORDER_SERVICE,
        imports: [ConfigModule],
        inject: [ConfigService],
        useFactory: (config: ConfigService) => ({
          transport: Transport.TCP,
          options: {
            host: config.get<string>('ORDER_TCP_HOST', '127.0.0.1'),
            port: config.get<number>('ORDER_TCP_PORT', 4002),
          },
        }),
      },
    ]),
  ],
  exports: [ClientsModule],
})
export class GatewayClientsModule {}
