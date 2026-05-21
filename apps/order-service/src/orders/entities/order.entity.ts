import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { OrderItem } from './order-item.entity';

/** Siparis yasam dongusu durumlari. */
export enum OrderStatus {
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
}

/** decimal kolonlari okurken sayiya ceviren transformer. */
export const decimalTransformer = {
  to: (value: number): number => value,
  from: (value: string | null): number =>
    value == null ? 0 : parseFloat(value),
};

/**
 * orders tablosu (order_db).
 * order_items ile 1-N iliski (Dokuman 7 - Veri Modelleme, FK stratejisi).
 */
@Entity('orders')
export class Order {
  @PrimaryGeneratedColumn()
  id: number;

  @Index('idx_orders_user')
  @Column({ name: 'user_id', type: 'int' })
  userId: number;

  @Column({ type: 'enum', enum: OrderStatus, default: OrderStatus.PENDING })
  status: OrderStatus;

  @Column({
    name: 'total_amount',
    type: 'decimal',
    precision: 12,
    scale: 2,
    default: 0,
    transformer: decimalTransformer,
  })
  totalAmount: number;

  /** Basarili odeme sonrasi payment-service kayit id'si. */
  @Column({ name: 'payment_id', type: 'int', nullable: true })
  paymentId: number | null;

  /** Saga basarisiz olursa hata aciklamasi. */
  @Column({
    name: 'failure_reason',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  failureReason: string | null;

  @OneToMany(() => OrderItem, (item) => item.order, { cascade: true })
  items: OrderItem[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
