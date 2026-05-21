# 03 — Product Service

> Kaynak: `apps/product-service/`

Product Service ürün kataloğunu ve stok bilgisini yönetir. Kendi PostgreSQL
veritabanına (`product_db`) ve performans için bir **Redis cache** katmanına
sahiptir. Dışarıya HTTP iş ucu açmaz; yalnızca **TCP mesajlaşmasıyla** çağrılır.

## 1. Sorumluluklar

1. Ürün **CRUD** — ekleme, listeleme, tekil getirme, stok güncelleme.
2. **Cache** — sık sorgulanan ürün listesini Redis'te tutma.
3. **Doğrulama** — gelen verilerin DTO + class-validator ile kontrolü.
4. **Saga stok operasyonları** — kontrol, düşüm, telafi (iade).

## 2. Veri Katmanı — TypeORM + `product_db`

> Kaynak: `products/entities/product.entity.ts`

`Product` entity'si `products` tablosuna eşlenir:

| Kolon | Tip | Not |
|-------|-----|-----|
| `id` | serial PK | Birincil anahtar |
| `name` | varchar(150) | `idx_products_name` index'i |
| `description` | varchar(500), null olabilir | |
| `price` | decimal(12,2) | Okurken `number`'a çevrilir (transformer) |
| `stock` | int, varsayılan 0 | |
| `created_at` / `updated_at` | timestamp | Otomatik |

`TypeOrmModule.forRootAsync` ile `product_db`'ye bağlanılır; `synchronize: true`
geliştirme kolaylığı için şemayı entity'lerden otomatik üretir.

> **decimal → number:** PostgreSQL `decimal` tipini TypeORM string olarak
> döndürür. Entity'deki `transformer` ile `price` okunurken `parseFloat`
> uygulanır; böylece uygulama her zaman sayı ile çalışır.

## 3. Doğrulama (Validation)

> Kaynak: `products/dto/create-product.dto.ts`

Ürün oluşturma `CreateProductDto` ile doğrulanır (class-validator):

- `name` — string, 2–150 karakter
- `description` — opsiyonel string, ≤500 karakter
- `price` — sayı, ≥0, en çok 2 ondalık
- `stock` — tam sayı, ≥0

Doğrulama **iki kez** yapılır (savunma derinliği): önce API Gateway'de,
sonra Product Service'in kendi global `ValidationPipe`'ında. Geçersiz veri
`400 Bad Request` ile, alan bazlı mesajlarla reddedilir.

## 4. Redis Cache (Cache-Aside Deseni)

> Kaynak: `redis/redis.service.ts`, `products/products.service.ts`

Ürün **listesi** sık okunan ama seyrek değişen bir veridir; bu yüzden
cache'lenir. Uygulanan desen **cache-aside**:

```mermaid
flowchart TD
  A[findAll çağrısı] --> B{Redis'te<br/>products:all var mı?}
  B -->|HIT| C[Cache'ten döndür]
  B -->|MISS| D[product_db'den SELECT]
  D --> E[Listeyi Redis'e yaz - TTL]
  E --> F[Listeyi döndür]
```

- **Anahtar:** `products:all`
- **TTL:** `REDIS_TTL` (varsayılan 30 sn) — eski veri en fazla bu kadar yaşar.
- **Geçersiz kılma (invalidation):** ürün eklendiğinde, stok güncellendiğinde,
  stok düşüldüğünde veya iade edildiğinde `products:all` anahtarı silinir.
  Böylece bir sonraki okuma taze veri çeker.

**Dayanıklılık:** `RedisService` tüm Redis hatalarını yutar — Redis erişilemezse
işlem "cache-miss" gibi davranır ve servis Redis'siz de çalışmaya devam eder.

## 5. TCP Uçları (Message Pattern'lar)

> Kaynak: `products/products.controller.ts`

| Pattern | Servis metodu | Kullanım |
|---------|---------------|----------|
| `product.create` | `create()` | Ürün ekle |
| `product.findAll` | `findAll()` | Listele (cache'li) |
| `product.findOne` | `findOne()` | Tekil getir |
| `product.updateStock` | `updateStock()` | Stok güncelle |
| `product.checkStock` | `checkStock()` | **Saga 1. adım** |
| `product.decrementStock` | `decrementStock()` | **Saga 3. adım** |
| `product.releaseStock` | `releaseStock()` | **Saga telafi** |

## 6. Saga Stok Operasyonları

Product Service, Order Service'in Saga akışında üç kritik rol üstlenir.

### 6.1. `checkStock` — yan etkisiz kontrol

Ürünü bulur, `stock >= istenenMiktar` ise `available: true` döner. Veriyi
değiştirmez; ayrıca fiyatı da döndürür (Saga toplam tutarı bununla hesaplar).

### 6.2. `decrementStock` — atomik stok düşümü

Stok düşümü **tek bir atomik SQL UPDATE** ile yapılır:

```sql
UPDATE products SET stock = stock - :miktar
WHERE id = :id AND stock >= :miktar
```

Etkilenen satır sayısı 0 ise: ya ürün yoktur (`404`) ya da stok yetersizdir
(`409 Conflict`). `WHERE stock >= :miktar` koşulu sayesinde **yarış durumu
(race condition)** önlenir — kontrol ile düşüm arasında stok tükenirse
düşüm güvenle başarısız olur ve Saga telafiyi tetikler.

### 6.3. `releaseStock` — telafi işlemi

Saga başarısız olursa, daha önce düşülen stok geri yüklenir:
`stock = stock + :miktar`. Bu, bir **compensating transaction**'dır.

## 7. Önyükleme (`main.ts`)

Product Service **hibrit uygulamadır**:

- **TCP mikroservis** (`PRODUCT_TCP_PORT`, 4001) — tüm iş uçları.
- **HTTP sunucu** (`PRODUCT_HTTP_PORT`, 3001) — yalnızca `/health` ve `/metrics`.

TCP dinleyicisi `0.0.0.0` adresine bağlanır; böylece hem yerelde hem de
Docker/Kubernetes ağında erişilebilir.

## 8. Karşılanan Gereksinimler

- ✅ CRUD işlemleri (ekleme, listeleme, stok güncelleme)
- ✅ Redis caching (sık sorgulanan listeler)
- ✅ class-validator + DTO doğrulama
- ✅ TypeORM ile kendi veritabanı (`product_db`)

Sonraki doküman: [04 — Order Service & Saga](04-order-service-saga.md)
