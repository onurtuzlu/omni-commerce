import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import {
  PAYMENT_PATTERNS,
  ProcessPaymentRequest,
  RefundPaymentRequest,
} from '@app/common';
import { PaymentsService } from './payments.service';

/**
 * Payment Service TCP arayuzu.
 * Order Saga tarafindan cagrilir.
 */
@Controller()
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  /** Saga 2. adim: odeme. */
  @MessagePattern(PAYMENT_PATTERNS.PROCESS)
  process(@Payload() payload: ProcessPaymentRequest) {
    return this.paymentsService.process(payload);
  }

  /** Saga telafi: odeme iadesi. */
  @MessagePattern(PAYMENT_PATTERNS.REFUND)
  refund(@Payload() payload: RefundPaymentRequest) {
    return this.paymentsService.refund(payload.paymentId, payload.orderId);
  }

  @MessagePattern(PAYMENT_PATTERNS.FIND_ALL)
  findAll() {
    return this.paymentsService.findAll();
  }
}
