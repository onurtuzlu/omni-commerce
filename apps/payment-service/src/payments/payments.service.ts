import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PaymentResult, ProcessPaymentRequest } from '@app/common';
import { PaymentCircuitBreaker } from './circuit-breaker.service';
import { Payment, PaymentStatus } from './entities/payment.entity';

/**
 * Odeme is mantigi.
 * Tum odeme cagrilari Circuit Breaker uzerinden gecer; her deneme
 * (basarili/basarisiz) payment_db'ye kayit edilir.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @InjectRepository(Payment)
    private readonly payments: Repository<Payment>,
    private readonly circuitBreaker: PaymentCircuitBreaker,
  ) {}

  /** Saga 2. adim: odeme alma. */
  async process(req: ProcessPaymentRequest): Promise<PaymentResult> {
    const payment = await this.payments.save(
      this.payments.create({
        orderId: req.orderId,
        userId: req.userId,
        amount: req.amount,
        status: PaymentStatus.FAILED,
      }),
    );

    try {
      const result = await this.circuitBreaker.fire(req.orderId, req.amount);
      payment.status = PaymentStatus.COMPLETED;
      payment.transactionRef = result.transactionRef;
      payment.reason = null;
      await this.payments.save(payment);
      this.logger.log(
        `Odeme BASARILI -> payment #${payment.id}, order #${req.orderId}`,
      );
    } catch (err) {
      payment.status = PaymentStatus.FAILED;
      payment.reason = this.describeError(err);
      await this.payments.save(payment);
      this.logger.warn(
        `Odeme BASARISIZ -> payment #${payment.id}: ${payment.reason}`,
      );
    }

    return this.toResult(payment);
  }

  /**
   * Saga telafi islemi: basarili bir odemeyi iade eder.
   */
  async refund(paymentId: number, orderId: number): Promise<PaymentResult> {
    const payment = await this.payments.findOne({
      where: { id: paymentId },
    });
    if (!payment) {
      throw new NotFoundException(`Odeme bulunamadi: #${paymentId}`);
    }

    if (payment.status === PaymentStatus.COMPLETED) {
      payment.status = PaymentStatus.REFUNDED;
      payment.reason = `Siparis #${orderId} icin iade edildi (Saga telafi)`;
      await this.payments.save(payment);
      this.logger.warn(
        `TELAFI - odeme iade edildi -> payment #${paymentId}`,
      );
    } else {
      this.logger.log(
        `Iade atlandi -> payment #${paymentId} zaten ${payment.status}`,
      );
    }

    return this.toResult(payment);
  }

  /** Tum odeme kayitlari (denetim/gozlem icin). */
  findAll(): Promise<Payment[]> {
    return this.payments.find({ order: { id: 'DESC' } });
  }

  private toResult(payment: Payment): PaymentResult {
    return {
      paymentId: payment.id,
      orderId: payment.orderId,
      status: payment.status,
      amount: Number(payment.amount),
      transactionRef: payment.transactionRef ?? undefined,
      reason: payment.reason ?? undefined,
    };
  }

  /** opossum hata kodlarini anlasilir mesaja cevirir. */
  private describeError(err: unknown): string {
    const e = err as Error & { code?: string };
    if (e?.code === 'EOPENBREAKER') {
      return 'Odeme servisi gecici olarak kullanilamiyor (Circuit Breaker OPEN)';
    }
    if (e?.code === 'ETIMEDOUT') {
      return 'Odeme islemi zaman asimina ugradi';
    }
    return e?.message ?? 'Bilinmeyen odeme hatasi';
  }
}
