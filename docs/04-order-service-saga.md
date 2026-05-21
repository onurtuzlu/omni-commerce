# 04 — Order Service & Saga

> Kaynak: `apps/order-service/`

Order Service **projenin kalbidir**. Bir siparişin oluşturulması; stok, ödeme
ve yine stok olmak üzere birden çok servisi ilgilendiren **dağıtık bir işlemdir**.
Bu işlem **Saga Pattern** ile yönetilir.

## 1. Neden Saga?

Tek veritabanlı bir monolitte sipariş; tek bir veritabanı transaction'ı
(`BEGIN ... COMMIT`) ile atomik yapılabilir. Ama burada üç ayrı servis ve
üç ayrı veritabanı var — **dağıtık bir transaction** mümkün değildir.

**Saga**, dağıtık bir işlemi bir dizi **yerel transaction**'a böler. Bir adım
başarısız olursa, önceki başarılı adımların etkisini geri alan **telafi
işlemleri (compensating transactions)** çalıştırılır.

İki Saga türü vardır:

- **Choreography** — servisler event'lerle birbirini tetikler, merkezî
  koordinatör yoktur.
- **Orchestration** — merkezî bir **orchestrator** adımları sırayla yönetir.

Bu projede **Orchestration** kullanılır: `OrderSagaOrchestrator` sınıfı tüm
akışı tek yerden yönetir. Avantajı: akış tek bir dosyada okunur, hata yönetimi
ve telafi mantığı merkezîdir.

> Kaynak: `apps/order-service/src/saga/order-saga.orchestrator.ts`

## 2. Saga Adımları

Sipariş oluşturulduğunda orchestrator şu üç adımı sırayla yürütür:

```
ADIM 1: Stok Kontrolü   →  Product Service  (product.checkStock)
ADIM 2: Ödeme           →  Payment Service  (payment.process)
ADIM 3: Stok Düşümü     →  Product Service  (product.decrementStock)
```

Her adım önceki adımın başarısına bağlıdır. Adımlar **senkron TCP** çağrılarıdır
çünkü her adımın sonucu bir sonrakini belirler.

### Akışın ayrıntısı

1. **PENDING sipariş kaydı** — daha en baştan bir `Order` satırı `PENDING`
   durumunda oluşturulur. Böylece akış nerede biterse bitsin, geriye dönüp
   inceleyebileceğimiz bir kayıt vardır.
2. **Adım 1 — Stok Kontrolü:** sepetteki her kalem için `product.checkStock`
   çağrılır. Bir kalem bile yetersizse Saga durur. Bu adımda her ürünün
   güncel **fiyatı** da alınır ve siparişin **toplam tutarı** hesaplanır.
   Kalemler ve toplam tutar siparişe yazılır.
3. **Adım 2 — Ödeme:** hesaplanan tutar için `payment.process` çağrılır.
   Ödeme `COMPLETED` dönmezse Saga durur.
4. **Adım 3 — Stok Düşümü:** her kalem için `product.decrementStock` çağrılır.
5. **Başarı:** sipariş `COMPLETED` yapılır, `paymentId` yazılır ve Kafka'ya
   `order.created` + `order.completed` event'leri yayınlanır.

## 3. Telafi İşlemleri (Compensating Transactions)

Orchestrator, başarıyla tamamlanan her adım için bir **telafi işlemi** kaydeder
(bir "telafi yığını"). Bir adım başarısız olursa, kaydedilen telafiler
**ters sırada** çalıştırılır.

| Tamamlanan adım | Kaydedilen telafi |
|-----------------|-------------------|
| Ödeme başarılı | `payment.refund` — ödemeyi iade et |
| Stok düşümü başarılı (her kalem) | `product.releaseStock` — stoğu geri yükle |

> **Neden ters sıra?** Adımlar bağımlılık zinciri oluşturur. En son yapılanı
> ilk geri almak, ara durumların tutarlı kalmasını sağlar — tıpkı bir yığını
> (stack) boşaltmak gibi.

## 4. Hata Senaryoları

Hangi adımın başarısız olduğuna göre Saga'nın davranışı:

| Başarısız adım | Telafi | Sipariş durumu | Açıklama |
|----------------|--------|----------------|----------|
| **Adım 1** — Stok Kontrolü | gerek yok | `FAILED` | Henüz hiçbir şey değişmedi |
| **Adım 2** — Ödeme | gerek yok | `FAILED` | Stok henüz düşülmedi, ödeme alınamadı |
| **Adım 3** — Stok Düşümü | ödeme iadesi + (varsa) düşülen stokların iadesi | `FAILED` | Para alındı ama stok ayrılamadı → para iade edilir |

Sonuç ne olursa olsun:

- Sipariş kaydı `COMPLETED` **veya** `FAILED` olarak kalıcılaşır
  (`FAILED` ise `failureReason` doldurulur).
- Uygun Kafka event'i yayınlanır.
- API çağrısı **başarılıdır** (HTTP 201) — dönen veride `status` alanı
  siparişin gerçek sonucunu söyler. Yani "sipariş başarısız oldu" bir hata
  değil, bir **sonuçtur**; istemci `status`'a bakar.

## 5. Saga Akış Diyagramı (telafili)

```mermaid
sequenceDiagram
  participant OS as Saga Orchestrator
  participant PS as Product Service
  participant PAY as Payment Service
  participant K as Kafka

  OS->>OS: PENDING sipariş

  OS->>PS: 1) checkStock
  PS-->>OS: available ✔

  OS->>PAY: 2) process (ödeme)
  PAY-->>OS: COMPLETED ✔
  Note over OS: telafi kaydet: refund

  OS->>PS: 3) decrementStock
  PS-->>OS: HATA �‐ yetersiz stok

  rect rgb(255, 235, 235)
    Note over OS,PAY: TELAFİ (ters sıra)
    OS->>PAY: refund (ödeme iadesi)
    PAY-->>OS: REFUNDED
  end

  OS->>OS: sipariş FAILED + failureReason
  OS-)K: order.failed
```

## 6. Event-Driven Mimari (Kafka)

> Kaynak: `order-saga.orchestrator.ts` → `emitEvent()`

Saga tamamlandığında siparişin sonucu **Kafka'ya event olarak yayınlanır**:

| Topic | Ne zaman |
|-------|----------|
| `order.created` | Sipariş başarıyla oluşturuldu |
| `order.completed` | Sipariş tamamlandı (created ile birlikte) |
| `order.failed` | Sipariş başarısız oldu |

Event gövdesi `OrderEventPayload` tipindedir (orderId, userId, status,
totalAmount, items, reason, timestamp). API Gateway bu event'leri tüketir.

**Önemli:** Event yayını **asenkron** ve **best-effort**'tur — Kafka erişilemese
bile sipariş işlemi tamamlanır; yayınlama hatası loglanıp yutulur. Bu, asenkron
haberleşmenin temel avantajıdır: bildirim kanalı, ana iş akışını bloklamaz.

Kafka üreticisi (`ClientKafka`) orchestrator'ın `onModuleInit`'inde bağlanır.

## 7. Veri Modeli

> Kaynak: `orders/entities/`

İki entity, 1-N ilişkiyle bağlıdır:

- **`Order`** (`orders` tablosu) — `id`, `userId`, `status`
  (`PENDING`/`COMPLETED`/`FAILED`), `totalAmount`, `paymentId`,
  `failureReason`, zaman damgaları.
- **`OrderItem`** (`order_items` tablosu) — `id`, `order` (FK), `productId`,
  `productName`, `quantity`, `unitPrice`, `lineTotal`.

`OrderItem.order` → `Order.id`'ye `ON DELETE CASCADE` ile bağlıdır. Sipariş
kalemleri, sipariş anındaki fiyatı (`unitPrice`) saklar — ürün fiyatı sonradan
değişse bile geçmiş sipariş tutarı doğru kalır.

## 8. TCP Uçları

| Pattern | Açıklama |
|---------|----------|
| `order.create` | Saga'yı tetikler |
| `order.findAll` | Kullanıcının siparişleri |
| `order.findOne` | Tek sipariş (sahiplik kontrollü) |

`order.findOne`, siparişin istek sahibine ait olup olmadığını denetler;
değilse `403 Forbidden` döner.

## 9. Persistence Katmanı

> Kaynak: `orders/orders.service.ts`

`OrdersService`, Saga'nın durum geçişlerini veritabanına yansıtır:
`createPendingOrder`, `attachItems` (kalemler + toplam), `markCompleted`,
`markFailed`, `findAllByUser`, `findOneForUser`. Orchestrator iş akışını,
`OrdersService` ise kalıcılığı yönetir — sorumluluklar ayrıdır.

## 10. Karşılanan Gereksinimler

- ✅ Saga Pattern (Orchestration)
- ✅ Compensating Transaction (telafi işlemleri)
- ✅ Event-Driven (Kafka `order.*` event'leri)
- ✅ TypeORM ile kendi veritabanı (`order_db`)

Sonraki doküman: [05 — Payment Service & Circuit Breaker](05-payment-service-circuit-breaker.md)
