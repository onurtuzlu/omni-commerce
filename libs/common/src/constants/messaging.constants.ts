/**
 * Servisler arasi haberlesme sabitleri.
 * - TCP message pattern'lari (senkron istek/yanit)
 * - Kafka topic'leri (asenkron event yayini)
 * - ClientsModule injection token'lari
 */

/** ClientsModule icin servis injection token'lari */
export const PRODUCT_SERVICE = 'PRODUCT_SERVICE';
export const ORDER_SERVICE = 'ORDER_SERVICE';
export const PAYMENT_SERVICE = 'PAYMENT_SERVICE';
export const KAFKA_PRODUCER = 'KAFKA_PRODUCER';

/** Product Service - TCP message pattern'lari */
export const PRODUCT_PATTERNS = {
  CREATE: 'product.create',
  FIND_ALL: 'product.findAll',
  FIND_ONE: 'product.findOne',
  UPDATE_STOCK: 'product.updateStock',
  CHECK_STOCK: 'product.checkStock', // Saga 1. adim: stok kontrolu
  DECREMENT_STOCK: 'product.decrementStock', // Saga 3. adim: stok dusumu
  RELEASE_STOCK: 'product.releaseStock', // Telafi: stok geri yukleme
} as const;

/** Order Service - TCP message pattern'lari */
export const ORDER_PATTERNS = {
  CREATE: 'order.create',
  FIND_ALL: 'order.findAll',
  FIND_ONE: 'order.findOne',
} as const;

/** Payment Service - TCP message pattern'lari */
export const PAYMENT_PATTERNS = {
  PROCESS: 'payment.process', // Saga 2. adim: odeme
  REFUND: 'payment.refund', // Telafi: odeme iadesi
  FIND_ALL: 'payment.findAll',
} as const;

/** Kafka topic'leri - siparis yasam dongusu eventlari */
export const KAFKA_TOPICS = {
  ORDER_CREATED: 'order.created',
  ORDER_COMPLETED: 'order.completed',
  ORDER_FAILED: 'order.failed',
} as const;

/** Kafka consumer group id'leri */
export const KAFKA_GROUPS = {
  GATEWAY: 'omni-gateway-consumer',
  ORDER: 'omni-order-consumer',
} as const;
