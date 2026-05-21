# 05 — Payment Service & Circuit Breaker

> Kaynak: `apps/payment-service/`

Payment Service ödeme işlemlerini yürütür. Gerçek bir banka entegrasyonu yerine
**mock (sahte) bir ödeme sağlayıcısı** kullanır ve bu güvenilmez bağımlılığı
**Circuit Breaker** deseniyle korur.

## 1. Sorumluluklar

1. **Mock ödeme** — 3. parti bir ödeme servisini simüle etmek.
2. **Circuit Breaker** — başarısız ödemeler karşısında sistemi korumak.
3. **Kayıt tutma** — her ödeme denemesini (başarılı/başarısız) `payment_db`'ye yazmak.
4. **İade** — Saga telafisi için ödemeleri geri almak.

## 2. Mock Ödeme Sağlayıcısı

> Kaynak: `payments/payment-gateway.mock.ts`

`PaymentGatewayMock`, gerçek bir banka API'sinin **güvenilmezliğini** taklit eder:

- **Gecikme:** her çağrıda `PAYMENT_LATENCY_MS` (varsayılan 200 ms) bekler.
- **Hata oranı:** `PAYMENT_FAILURE_RATE` (varsayılan **%30**) olasılıkla
  exception fırlatır ("Banka sağlayıcısı ödemeyi reddetti").
- Başarılıysa bir `transactionRef` (işlem referansı) döndürür.

Bu rastgele hatalar, Circuit Breaker'ın gerçekten devreye girmesini ve
test edilebilmesini sağlar.

## 3. Circuit Breaker Nedir?

**Problem:** Bir dış bağımlılık (ör. banka API'si) yavaşlar veya hata vermeye
başlarsa, ona istek atmaya devam etmek kötüdür:

- Her istek zaman aşımına kadar bekler → kaynaklar (thread, bağlantı) tükenir.
- Hata, çağıran servislere yayılır → **çağlayan hata (cascading failure)**.

**Çözüm:** Circuit Breaker, bir elektrik sigortası gibi davranır. Bağımlılık
çok hata verirse "devreyi açar" ve bir süre **ona hiç istek atmadan** çağrıları
hızlıca reddeder. Bu, hem çağıran servisi korur hem de hatalı bağımlılığa
toparlanma fırsatı verir.

Bu projede `opossum` kütüphanesi kullanılır.

> Kaynak: `payments/circuit-breaker.service.ts`

## 4. Üç Durum: Closed / Open / Half-Open

```mermaid
stateDiagram-v2
  [*] --> CLOSED
  CLOSED --> OPEN: hata oranı eşiği aştı
  OPEN --> HALF_OPEN: resetTimeout doldu
  HALF_OPEN --> CLOSED: deneme başarılı
  HALF_OPEN --> OPEN: deneme başarısız
```

| Durum | Davranış |
|-------|----------|
| **CLOSED** | Normal çalışma. İstekler sağlayıcıya gider. Hata oranı izlenir. |
| **OPEN** | Devre açık. İstekler sağlayıcıya **hiç gitmez**, anında reddedilir (`EOPENBREAKER`). Hızlı başarısızlık. |
| **HALF-OPEN** | `resetTimeout` sonrası tek bir deneme isteği geçirilir. Başarılıysa → CLOSED, başarısızsa → tekrar OPEN. |

### opossum parametreleri (`.env`'den)

| Parametre | Değişken | Varsayılan | Anlamı |
|-----------|----------|-----------|--------|
| `timeout` | `CB_TIMEOUT` | 3000 ms | Bu süreyi aşan çağrı başarısız sayılır |
| `errorThresholdPercentage` | `CB_ERROR_THRESHOLD` | 50 | Hata yüzdesi bunu aşınca devre açılır |
| `resetTimeout` | `CB_RESET_TIMEOUT` | 10000 ms | OPEN'dan HALF-OPEN'a geçiş süresi |
| `volumeThreshold` | — | 3 | Devrenin açılabilmesi için penceredeki min. istek sayısı |

`volumeThreshold` sayesinde devre, tek bir şanssız hatayla değil, anlamlı
sayıda istek görüldükten sonra açılır.

Durum geçişleri (`open`, `halfOpen`, `close`, `reject`, `timeout`) loglanır;
anlık durum `GET http://localhost:3003/health` ile görülebilir.

## 5. Ödeme Akışı

> Kaynak: `payments/payments.service.ts` → `process()`

```mermaid
flowchart TD
  A[payment.process çağrısı] --> B[payment_db'ye FAILED kaydı oluştur]
  B --> C{Circuit Breaker<br/>durumu}
  C -->|CLOSED / HALF-OPEN| D[Mock sağlayıcıyı çağır]
  C -->|OPEN| E[Anında reddet - EOPENBREAKER]
  D -->|başarılı| F[Kayıt COMPLETED + transactionRef]
  D -->|hata| G[Kayıt FAILED + neden]
  E --> G
  F --> H[PaymentResult döndür]
  G --> H
```

Dikkat edilecek noktalar:

- Ödeme kaydı **önce** `FAILED` olarak oluşturulur, başarı halinde güncellenir.
  Böylece her deneme — başarılı olsun ya da olmasın — `payment_db`'de iz bırakır
  (denetim/audit için).
- `process()` hata fırlatmaz; her zaman bir `PaymentResult` döndürür. Sonuç
  `status` alanında (`COMPLETED`/`FAILED`) taşınır. Saga bu alana bakar.
- Devre OPEN iken hata `EOPENBREAKER` koduyla gelir; servis bunu anlaşılır
  bir mesaja çevirir ("Ödeme servisi geçici olarak kullanılamıyor").

## 6. Saga ile İlişki

Payment Service, Order Saga'sının **2. adımıdır**:

- **`payment.process`** — Saga ödeme adımı. `FAILED` dönerse Saga durur ve
  sipariş başarısız olur.
- **`payment.refund`** — Saga **telafi** işlemi. Stok düşümü (Adım 3) başarısız
  olduğunda, başarılı ödeme bu uçla iade edilir; kaydın durumu `REFUNDED` olur.

Circuit Breaker OPEN iken `payment.process` hızlıca `FAILED` döner → Saga
beklemeden siparişi başarısız işaretler → **sistem kilitlenmez**. Circuit
Breaker'ın amacı tam olarak budur.

## 7. Veri Modeli

> Kaynak: `payments/entities/payment.entity.ts`

`Payment` entity'si (`payments` tablosu):

| Kolon | Tip | Not |
|-------|-----|-----|
| `id` | serial PK | |
| `order_id` | int | `idx_payments_order` index'i |
| `user_id` | int | |
| `amount` | decimal(12,2) | |
| `status` | enum | `COMPLETED` / `FAILED` / `REFUNDED` |
| `transaction_ref` | varchar, null olabilir | Başarılı ödemenin referansı |
| `reason` | varchar, null olabilir | Hata/iade açıklaması |
| `created_at` / `updated_at` | timestamp | |

## 8. Karşılanan Gereksinimler

- ✅ Mock ödeme (3. parti servis simülasyonu)
- ✅ Circuit Breaker (Closed / Open / Half-Open)
- ✅ TypeORM ile kendi veritabanı (`payment_db`)

Sonraki doküman: [06 — Veri Modelleme](06-veri-modelleme.md)
