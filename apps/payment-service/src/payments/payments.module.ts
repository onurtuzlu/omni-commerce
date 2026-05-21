import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymentCircuitBreaker } from './circuit-breaker.service';
import { Payment } from './entities/payment.entity';
import { PaymentGatewayMock } from './payment-gateway.mock';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';

@Module({
  imports: [TypeOrmModule.forFeature([Payment])],
  controllers: [PaymentsController],
  providers: [PaymentsService, PaymentGatewayMock, PaymentCircuitBreaker],
  exports: [PaymentCircuitBreaker],
})
export class PaymentsModule {}
