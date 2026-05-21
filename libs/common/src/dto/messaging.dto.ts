/**
 * Servisler arasi TCP istek/yanit ve Kafka event sozlesmeleri.
 * Hem cagiran (Gateway / Order Saga) hem de cevaplayan servisler
 * ayni tipleri kullanir.
 */

/* ----------------------------- Stok (Product) ----------------------------- */

export interface CheckStockRequest {
  productId: number;
  quantity: number;
}

export interface CheckStockResponse {
  productId: number;
  name: string;
  available: boolean;
  currentStock: number;
  price: number;
}

export interface StockMutationRequest {
  productId: number;
  quantity: number;
  orderId?: number;
}

export interface StockMutationResponse {
  productId: number;
  stock: number;
}

/* ------------------------------ Odeme (Payment) --------------------------- */

export type PaymentStatus = 'COMPLETED' | 'FAILED' | 'REFUNDED';

export interface ProcessPaymentRequest {
  orderId: number;
  userId: number;
  amount: number;
}

export interface PaymentResult {
  paymentId: number;
  orderId: number;
  status: PaymentStatus;
  amount: number;
  transactionRef?: string;
  reason?: string;
}

export interface RefundPaymentRequest {
  paymentId: number;
  orderId: number;
}

/* ------------------------------ Kafka event ------------------------------- */

export interface OrderEventItem {
  productId: number;
  quantity: number;
  price: number;
}

/** order.created / order.completed / order.failed event govdesi */
export interface OrderEventPayload {
  orderId: number;
  userId: number;
  status: string;
  totalAmount: number;
  items: OrderEventItem[];
  reason?: string;
  timestamp: string;
}
