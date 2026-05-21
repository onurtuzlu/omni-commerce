import { Controller, Logger } from '@nestjs/common';
import { EventPattern, Payload } from '@nestjs/microservices';
import { KAFKA_TOPICS, OrderEventPayload } from '@app/common';

/**
 * Event-Driven mimarinin tuketici tarafi (Dokuman 14).
 * Order Service'in Kafka'ya yayinladigi siparis yasam dongusu
 * eventlarini dinler ve ELK uyumlu JSON log uretir.
 */
@Controller()
export class EventsController {
  private readonly logger = new Logger('OrderEvents');

  @EventPattern(KAFKA_TOPICS.ORDER_CREATED)
  onOrderCreated(@Payload() event: OrderEventPayload): void {
    this.logEvent(KAFKA_TOPICS.ORDER_CREATED, event);
  }

  @EventPattern(KAFKA_TOPICS.ORDER_COMPLETED)
  onOrderCompleted(@Payload() event: OrderEventPayload): void {
    this.logEvent(KAFKA_TOPICS.ORDER_COMPLETED, event);
  }

  @EventPattern(KAFKA_TOPICS.ORDER_FAILED)
  onOrderFailed(@Payload() event: OrderEventPayload): void {
    this.logEvent(KAFKA_TOPICS.ORDER_FAILED, event);
  }

  private logEvent(topic: string, event: OrderEventPayload): void {
    this.logger.log(
      JSON.stringify({
        event: 'kafka_consume',
        topic,
        orderId: event?.orderId,
        userId: event?.userId,
        status: event?.status,
        totalAmount: event?.totalAmount,
        reason: event?.reason,
      }),
    );
  }
}
