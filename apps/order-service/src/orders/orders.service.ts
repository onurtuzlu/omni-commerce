import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OrderItem } from './entities/order-item.entity';
import { Order, OrderStatus } from './entities/order.entity';

/** Stok kontrolu sonrasi fiyatlandirilmis siparis kalemi. */
export interface PricedOrderItem {
  productId: number;
  quantity: number;
  name: string;
  price: number;
}

/**
 * Siparis kaliciligi (persistence) katmani.
 * Saga akisinin durum gecislerini DB'ye yansitir.
 */
@Injectable()
export class OrdersService {
  private readonly logger = new Logger(OrdersService.name);

  constructor(
    @InjectRepository(Order)
    private readonly orders: Repository<Order>,
    @InjectRepository(OrderItem)
    private readonly orderItems: Repository<OrderItem>,
  ) {}

  /** Saga baslangici: PENDING durumunda bos siparis olusturur. */
  async createPendingOrder(userId: number): Promise<Order> {
    const order = await this.orders.save(
      this.orders.create({
        userId,
        status: OrderStatus.PENDING,
        totalAmount: 0,
      }),
    );
    this.logger.log(`PENDING siparis olusturuldu: #${order.id}`);
    return order;
  }

  /** Stok kontrolu sonrasi kalemleri ve toplam tutari kaydeder. */
  async attachItems(
    order: Order,
    priced: PricedOrderItem[],
    totalAmount: number,
  ): Promise<void> {
    const items = priced.map((item) =>
      this.orderItems.create({
        order,
        productId: item.productId,
        productName: item.name,
        quantity: item.quantity,
        unitPrice: item.price,
        lineTotal: item.price * item.quantity,
      }),
    );
    await this.orderItems.save(items);
    order.totalAmount = totalAmount;
    await this.orders.save(order);
  }

  /** Saga basarili: COMPLETED. */
  async markCompleted(order: Order, paymentId: number): Promise<Order> {
    order.status = OrderStatus.COMPLETED;
    order.paymentId = paymentId;
    order.failureReason = null;
    await this.orders.save(order);
    return this.findOne(order.id);
  }

  /** Saga basarisiz: FAILED + hata nedeni. */
  async markFailed(order: Order, reason: string): Promise<Order> {
    order.status = OrderStatus.FAILED;
    order.failureReason = reason.slice(0, 500);
    await this.orders.save(order);
    return this.findOne(order.id);
  }

  /** Kullanicinin tum siparisleri (kalemleriyle). */
  findAllByUser(userId: number): Promise<Order[]> {
    return this.orders.find({
      where: { userId },
      relations: { items: true },
      order: { id: 'DESC' },
    });
  }

  /** Tek siparis - yoksa 404. */
  async findOne(id: number): Promise<Order> {
    const order = await this.orders.findOne({
      where: { id },
      relations: { items: true },
    });
    if (!order) {
      throw new NotFoundException(`Siparis bulunamadi: #${id}`);
    }
    return order;
  }

  /** Tek siparis + sahiplik kontrolu. */
  async findOneForUser(id: number, userId: number): Promise<Order> {
    const order = await this.findOne(id);
    if (order.userId !== userId) {
      throw new ForbiddenException('Bu siparise erisim yetkiniz yok');
    }
    return order;
  }
}
