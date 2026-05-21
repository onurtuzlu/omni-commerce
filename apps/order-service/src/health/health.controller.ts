import { Controller, Get } from '@nestjs/common';

/** Kubernetes probe'lari icin HTTP saglik ucu. */
@Controller('health')
export class HealthController {
  @Get()
  check() {
    return {
      status: 'ok',
      service: 'order-service',
      timestamp: new Date().toISOString(),
    };
  }
}
