import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import CircuitBreaker from 'opossum';
import {
  MockChargeResult,
  PaymentGatewayMock,
} from './payment-gateway.mock';

/**
 * Circuit Breaker (Dokuman 13 - Closed / Open / Half-Open).
 *
 * Mock odeme saglayicisini sarar. Hata orani esigi asilinca devre OPEN
 * konumuna gecer ve sonraki istekler saglayiciya hic gitmeden hizlica
 * reddedilir - boylece guvenilmez bagimlilik tum sistemi cokertmez.
 * resetTimeout sonunda HALF-OPEN'a gecip tek bir deneme yapar.
 */
@Injectable()
export class PaymentCircuitBreaker {
  private readonly logger = new Logger('CircuitBreaker');
  private readonly breaker: CircuitBreaker<[number, number], MockChargeResult>;

  constructor(
    private readonly gateway: PaymentGatewayMock,
    config: ConfigService,
  ) {
    this.breaker = new CircuitBreaker(
      (orderId: number, amount: number) => this.gateway.charge(orderId, amount),
      {
        timeout: config.get<number>('CB_TIMEOUT', 3000),
        errorThresholdPercentage: config.get<number>('CB_ERROR_THRESHOLD', 50),
        resetTimeout: config.get<number>('CB_RESET_TIMEOUT', 10000),
        volumeThreshold: 3,
        rollingCountTimeout: 10000,
        rollingCountBuckets: 10,
        name: 'payment-gateway',
      },
    );

    this.breaker.on('open', () =>
      this.logger.error('Devre durumu -> OPEN (odemeler gecici olarak durduruldu)'),
    );
    this.breaker.on('halfOpen', () =>
      this.logger.warn('Devre durumu -> HALF-OPEN (tek deneme yapilacak)'),
    );
    this.breaker.on('close', () =>
      this.logger.log('Devre durumu -> CLOSED (normal calisma)'),
    );
    this.breaker.on('reject', () =>
      this.logger.warn('Istek reddedildi -> devre OPEN, saglayiciya gidilmedi'),
    );
    this.breaker.on('timeout', () =>
      this.logger.warn('Istek zaman asimina ugradi'),
    );
  }

  /** Korumali odeme cagrisi - devre acikken EOPENBREAKER ile reddeder. */
  fire(orderId: number, amount: number): Promise<MockChargeResult> {
    return this.breaker.fire(orderId, amount);
  }

  /** Anlik devre durumu (gozlemlenebilirlik icin). */
  get state(): 'OPEN' | 'HALF_OPEN' | 'CLOSED' {
    if (this.breaker.opened) {
      return 'OPEN';
    }
    if (this.breaker.halfOpen) {
      return 'HALF_OPEN';
    }
    return 'CLOSED';
  }

  /** Devre istatistikleri (basari/hata/red sayilari). */
  get stats(): Record<string, number> {
    const s = this.breaker.stats;
    return {
      successes: s.successes,
      failures: s.failures,
      rejects: s.rejects,
      timeouts: s.timeouts,
      fires: s.fires,
    };
  }
}
