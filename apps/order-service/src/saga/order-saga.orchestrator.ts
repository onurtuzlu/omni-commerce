import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ClientKafka, ClientProxy } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import {
  CheckStockResponse,
  KAFKA_PRODUCER,
  KAFKA_TOPICS,
  OrderEventPayload,
  PAYMENT_PATTERNS,
  PAYMENT_SERVICE,
  PaymentResult,
  PRODUCT_PATTERNS,
  PRODUCT_SERVICE,
  StockMutationResponse,
} from '@app/common';
import { Order } from '../orders/entities/order.entity';
import { OrdersService, PricedOrderItem } from '../orders/orders.service';

interface RequestedItem {
  productId: number;
  quantity: number;
}

/** Telafi (compensating) islemi - hata halinde geri alma adimi. */
interface Compensation {
  label: string;
  run: () => Promise<unknown>;
}

/**
 * Saga Orchestrator (Dokuman 12 - Saga Pattern / Orchestration).
 *
 * Akis:  Stok Kontrolu  ->  Odeme  ->  Stok Dusumu
 * Herhangi bir adim basarisiz olursa, o ana kadar tamamlanmis adimlarin
 * telafi (compensating transaction) islemleri TERS sirada calistirilir.
 * Sonuc ne olursa olsun siparis durumu Kafka'ya event olarak yayinlanir.
 */
@Injectable()
export class OrderSagaOrchestrator implements OnModuleInit {
  private readonly logger = new Logger('OrderSaga');

  constructor(
    private readonly ordersService: OrdersService,
    @Inject(PRODUCT_SERVICE) private readonly productClient: ClientProxy,
    @Inject(PAYMENT_SERVICE) private readonly paymentClient: ClientProxy,
    @Inject(KAFKA_PRODUCER) private readonly kafkaClient: ClientKafka,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.kafkaClient.connect();
      this.logger.log('Kafka producer baglandi');
    } catch (err) {
      this.logger.warn(
        `Kafka producer baglanamadi: ${(err as Error).message}`,
      );
    }
  }

  /** Saga'yi calistirir ve sonuc siparisini (COMPLETED/FAILED) doner. */
  async execute(userId: number, items: RequestedItem[]): Promise<Order> {
    const order = await this.ordersService.createPendingOrder(userId);
    this.logger.log(
      `Saga basladi -> order #${order.id}, kullanici #${userId}`,
    );

    const compensations: Compensation[] = [];

    try {
      // ============ ADIM 1: STOK KONTROLU ============
      const priced: PricedOrderItem[] = [];
      for (const item of items) {
        const stock = await this.checkStock(item);
        if (!stock.available) {
          throw new Error(
            `Yetersiz stok: ${stock.name} (mevcut ${stock.currentStock}, istenen ${item.quantity})`,
          );
        }
        priced.push({
          productId: item.productId,
          quantity: item.quantity,
          name: stock.name,
          price: stock.price,
        });
      }
      const totalAmount = priced.reduce(
        (sum, i) => sum + i.price * i.quantity,
        0,
      );
      await this.ordersService.attachItems(order, priced, totalAmount);
      this.logger.log(
        `Adim 1/3 OK - stok yeterli, toplam tutar: ${totalAmount}`,
      );

      // ============ ADIM 2: ODEME ============
      const payment = await this.processPayment(
        order.id,
        userId,
        totalAmount,
      );
      if (payment.status !== 'COMPLETED') {
        throw new Error(payment.reason ?? 'Odeme reddedildi');
      }
      // Odeme basarili -> telafi: iade
      compensations.push({
        label: `payment #${payment.paymentId} iadesi`,
        run: () => this.refundPayment(payment.paymentId, order.id),
      });
      this.logger.log(
        `Adim 2/3 OK - odeme alindi: payment #${payment.paymentId}`,
      );

      // ============ ADIM 3: STOK DUSUMU ============
      for (const item of priced) {
        await this.decrementStock(item, order.id);
        // Stok dusuldu -> telafi: geri yukle
        compensations.push({
          label: `urun #${item.productId} stok iadesi (+${item.quantity})`,
          run: () => this.releaseStock(item, order.id),
        });
      }
      this.logger.log('Adim 3/3 OK - stok dusuldu');

      // ============ SAGA BASARILI ============
      const completed = await this.ordersService.markCompleted(
        order,
        payment.paymentId,
      );
      await this.emitEvent(KAFKA_TOPICS.ORDER_CREATED, completed);
      await this.emitEvent(KAFKA_TOPICS.ORDER_COMPLETED, completed);
      this.logger.log(`Saga TAMAMLANDI -> order #${order.id} COMPLETED`);
      return completed;
    } catch (err) {
      // ============ SAGA HATASI -> TELAFI ============
      const reason = (err as Error).message ?? 'Bilinmeyen Saga hatasi';
      this.logger.error(`Saga HATASI -> order #${order.id}: ${reason}`);

      // Telafi islemleri TERS sirada calisir
      for (const comp of [...compensations].reverse()) {
        try {
          await comp.run();
          this.logger.warn(`Telafi calisti -> ${comp.label}`);
        } catch (compErr) {
          this.logger.error(
            `Telafi BASARISIZ -> ${comp.label}: ${(compErr as Error).message}`,
          );
        }
      }

      const failed = await this.ordersService.markFailed(order, reason);
      await this.emitEvent(KAFKA_TOPICS.ORDER_FAILED, failed);
      this.logger.warn(`Saga sonu -> order #${order.id} FAILED`);
      return failed;
    }
  }

  /* --------------------- Saga adimlari (TCP cagrilari) -------------------- */

  /** Adim 1 */
  private checkStock(item: RequestedItem): Promise<CheckStockResponse> {
    return firstValueFrom(
      this.productClient.send<CheckStockResponse>(
        PRODUCT_PATTERNS.CHECK_STOCK,
        { productId: item.productId, quantity: item.quantity },
      ),
    );
  }

  /** Adim 2 */
  private processPayment(
    orderId: number,
    userId: number,
    amount: number,
  ): Promise<PaymentResult> {
    return firstValueFrom(
      this.paymentClient.send<PaymentResult>(PAYMENT_PATTERNS.PROCESS, {
        orderId,
        userId,
        amount,
      }),
    );
  }

  /** Adim 3 */
  private decrementStock(
    item: PricedOrderItem,
    orderId: number,
  ): Promise<StockMutationResponse> {
    return firstValueFrom(
      this.productClient.send<StockMutationResponse>(
        PRODUCT_PATTERNS.DECREMENT_STOCK,
        { productId: item.productId, quantity: item.quantity, orderId },
      ),
    );
  }

  /* ------------------------ Telafi islemleri ---------------------------- */

  private releaseStock(
    item: PricedOrderItem,
    orderId: number,
  ): Promise<StockMutationResponse> {
    return firstValueFrom(
      this.productClient.send<StockMutationResponse>(
        PRODUCT_PATTERNS.RELEASE_STOCK,
        { productId: item.productId, quantity: item.quantity, orderId },
      ),
    );
  }

  private refundPayment(
    paymentId: number,
    orderId: number,
  ): Promise<unknown> {
    return firstValueFrom(
      this.paymentClient.send(PAYMENT_PATTERNS.REFUND, {
        paymentId,
        orderId,
      }),
    );
  }

  /* --------------------- Kafka event yayini (Dokuman 14) ----------------- */

  private async emitEvent(topic: string, order: Order): Promise<void> {
    const payload: OrderEventPayload = {
      orderId: order.id,
      userId: order.userId,
      status: order.status,
      totalAmount: Number(order.totalAmount),
      items: (order.items ?? []).map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
        price: Number(item.unitPrice),
      })),
      reason: order.failureReason ?? undefined,
      timestamp: new Date().toISOString(),
    };

    try {
      await firstValueFrom(this.kafkaClient.emit(topic, payload));
      this.logger.log(`Kafka event yayinlandi -> ${topic} (order #${order.id})`);
    } catch (err) {
      this.logger.warn(
        `Kafka event yayinlanamadi (${topic}): ${(err as Error).message}`,
      );
    }
  }
}
