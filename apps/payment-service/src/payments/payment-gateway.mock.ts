import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface MockChargeResult {
  transactionRef: string;
}

/**
 * Mock Odeme Saglayicisi (proje gereksinimi: gercek banka API'si yerine
 * 3. parti bir servisi simule eden fonksiyon).
 *
 * Yapilandirilabilir gecikme ve hata orani ile gercek bir dis bagimliligin
 * guvenilmezligini taklit eder - Circuit Breaker'in test edilebilmesi icin.
 */
@Injectable()
export class PaymentGatewayMock {
  private readonly logger = new Logger('PaymentGatewayMock');
  private readonly failureRate: number;
  private readonly latencyMs: number;

  constructor(config: ConfigService) {
    this.failureRate = config.get<number>('PAYMENT_FAILURE_RATE', 0.3);
    this.latencyMs = config.get<number>('PAYMENT_LATENCY_MS', 200);
  }

  /**
   * 3. parti banka API cagrisini simule eder.
   * Basarisizlik durumunda exception firlatir (Circuit Breaker bunu sayar).
   */
  async charge(orderId: number, amount: number): Promise<MockChargeResult> {
    await this.delay(this.latencyMs);

    if (Math.random() < this.failureRate) {
      this.logger.warn(
        `Banka API REDDETTI -> order #${orderId}, tutar ${amount}`,
      );
      throw new Error('Banka saglayicisi odemeyi reddetti (simulasyon)');
    }

    const transactionRef = `TXN-${orderId}-${Date.now()}`;
    this.logger.log(
      `Banka API ONAYLADI -> order #${orderId}, ref ${transactionRef}`,
    );
    return { transactionRef };
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
