import { Controller, Get } from '@nestjs/common';
import { PaymentCircuitBreaker } from '../payments/circuit-breaker.service';

/**
 * HTTP saglik ucu.
 * Circuit Breaker'in anlik durumunu da raporlar (Closed/Open/Half-Open).
 */
@Controller('health')
export class HealthController {
  constructor(private readonly circuitBreaker: PaymentCircuitBreaker) {}

  @Get()
  check() {
    return {
      status: 'ok',
      service: 'payment-service',
      circuitBreaker: {
        state: this.circuitBreaker.state,
        stats: this.circuitBreaker.stats,
      },
      timestamp: new Date().toISOString(),
    };
  }
}
