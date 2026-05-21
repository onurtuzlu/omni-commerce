# 06 — Veri Modelleme

> İlgili dosyalar: her servisin `entities/` klasörü, `infra/postgres/init.sql`

## 1. Database per Service

Mikroservis mimarisinin temel ilkelerinden biri: **her servis kendi
veritabanına sahiptir** ve başka bir servisin veritabanına doğrudan erişmez.

| Servis | Veritabanı | Tablolar |
|--------|-----------|----------|
| API Gateway | `gateway_db` | `users` |
| Product Service | `product_db` | `products` |
| Order Service | `order_db` | `orders`, `order_items` |
| Payment Service | `payment_db` | `payments` |

**Neden?**

- **Gevşek bağlılık (loose coupling):** Bir servis şemasını değiştirdiğinde
  diğerleri etkilenmez.
- **Bağımsız ölçekleme:** Her veritabanı ayrı ayarlanabilir/ölçeklenebilir.
- **Hata izolasyonu:** Bir veritabanının sorunu yalnız kendi servisini etkiler.

**Bedeli:** Servisler arası veri tutarlılığı artık tek bir transaction ile
sağlanamaz — bu yüzden sipariş akışında **Saga Pattern** kullanılır
(bkz. [04](04-order-service-saga.md)).

Yerel kurulumda 4 veritabanı tek bir PostgreSQL instance'ında, ilk açılışta
çalışan `infra/postgres/init.sql` ile oluşturulur. Mantıksal izolasyon korunur:
her servis yalnız kendi veritabanına bağlanır.

## 2. Tablolar

### 2.1. `users` (gateway_db)

```sql
CREATE TABLE users (
  id          SERIAL PRIMARY KEY,
  email       VARCHAR(150) NOT NULL,
  full_name   VARCHAR(100) NOT NULL,
  password    VARCHAR(255) NOT NULL,   -- bcrypt hash
  created_at  TIMESTAMP NOT NULL DEFAULT now(),
  updated_at  TIMESTAMP NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_users_email ON users (email);
```

`password` alanı **her zaman bcrypt hash** tutar, asla düz metin.

### 2.2. `products` (product_db)

```sql
CREATE TABLE products (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(150) NOT NULL,
  description VARCHAR(500),
  price       NUMERIC(12,2) NOT NULL,
  stock       INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMP NOT NULL DEFAULT now(),
  updated_at  TIMESTAMP NOT NULL DEFAULT now()
);
CREATE INDEX idx_products_name ON products (name);
```

### 2.3. `orders` ve `order_items` (order_db)

```sql
CREATE TABLE orders (
  id             SERIAL PRIMARY KEY,
  user_id        INT NOT NULL,
  status         VARCHAR ENUM('PENDING','COMPLETED','FAILED') DEFAULT 'PENDING',
  total_amount   NUMERIC(12,2) NOT NULL DEFAULT 0,
  payment_id     INT,
  failure_reason VARCHAR(500),
  created_at     TIMESTAMP NOT NULL DEFAULT now(),
  updated_at     TIMESTAMP NOT NULL DEFAULT now()
);
CREATE INDEX idx_orders_user ON orders (user_id);

CREATE TABLE order_items (
  id           SERIAL PRIMARY KEY,
  order_id     INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id   INT NOT NULL,
  product_name VARCHAR(150) NOT NULL,
  quantity     INT NOT NULL,
  unit_price   NUMERIC(12,2) NOT NULL,
  line_total   NUMERIC(12,2) NOT NULL
);
CREATE INDEX idx_order_items_order ON order_items (order_id);
```

İlişki: bir `Order` — çok `OrderItem` (1-N).

### 2.4. `payments` (payment_db)

```sql
CREATE TABLE payments (
  id              SERIAL PRIMARY KEY,
  order_id        INT NOT NULL,
  user_id         INT NOT NULL,
  amount          NUMERIC(12,2) NOT NULL,
  status          VARCHAR ENUM('COMPLETED','FAILED','REFUNDED') DEFAULT 'FAILED',
  transaction_ref VARCHAR(100),
  reason          VARCHAR(500),
  created_at      TIMESTAMP NOT NULL DEFAULT now(),
  updated_at      TIMESTAMP NOT NULL DEFAULT now()
);
CREATE INDEX idx_payments_order ON payments (order_id);
```

## 3. İlişki Diyagramı

```mermaid
erDiagram
  USERS {
    int id PK
    string email UK
    string full_name
    string password
  }
  PRODUCTS {
    int id PK
    string name
    numeric price
    int stock
  }
  ORDERS {
    int id PK
    int user_id FK
    string status
    numeric total_amount
    int payment_id
  }
  ORDER_ITEMS {
    int id PK
    int order_id FK
    int product_id
    int quantity
    numeric unit_price
  }
  PAYMENTS {
    int id PK
    int order_id
    int user_id
    numeric amount
    string status
  }
  ORDERS ||--o{ ORDER_ITEMS : icerir
```

> Not: `orders.user_id`, `order_items.product_id`, `payments.order_id` gibi
> alanlar **mantıksal referanslardır**. Database-per-service ilkesi gereği
> servisler arası fiziksel `FOREIGN KEY` kurulmaz — yalnızca aynı veritabanı
> içindeki `order_items → orders` ilişkisi gerçek FK'dir.

## 4. Normalizasyon (1NF, 2NF, 3NF)

Tüm tablolar **3. Normal Form**'a uygundur:

- **1NF — Atomik değerler:** Her hücre tek bir değer tutar; tekrarlı grup yok.
  Bir siparişin birden çok kalemi `order_items` adlı **ayrı tabloda** tutulur;
  `orders` tablosuna virgüllü liste gibi sıkıştırılmaz.
- **2NF — Tam fonksiyonel bağımlılık:** Tüm tablolar tek kolonlu birincil
  anahtara (`id`) sahiptir; bileşik anahtar olmadığı için kısmî bağımlılık
  oluşamaz. Her kolon doğrudan PK'ya bağlıdır.
- **3NF — Geçişli bağımlılık yok:** Anahtar olmayan bir kolon, başka bir
  anahtar olmayan kolona bağlı değildir. Örn. `order_items.line_total` türetilmiş
  bir değerdir (`quantity × unit_price`); ancak fiyat sonradan değişebileceği
  için sipariş anındaki tutar **bilinçli olarak** saklanır — bu normalizasyon
  ihlali değil, geçmiş veriyi koruyan bir tasarım kararıdır.

## 5. Index Stratejisi

| Index | Tablo | Amaç |
|-------|-------|------|
| `uq_users_email` | users | E-posta benzersizliği + hızlı login araması |
| `idx_products_name` | products | Ürün adına göre arama |
| `idx_orders_user` | orders | "Kullanıcının siparişleri" sorgusu |
| `idx_order_items_order` | order_items | Bir siparişin kalemlerini çekme + FK |
| `idx_payments_order` | payments | Siparişe ait ödemeleri bulma |

Index'ler, **sık kullanılan WHERE/JOIN sütunlarına** konulmuştur. Birincil
anahtarlar (`id`) PostgreSQL tarafından zaten otomatik index'lenir.

## 6. ForeignKey ve Bütünlük

- `order_items.order_id → orders.id` ilişkisi `ON DELETE CASCADE` ile tanımlıdır:
  bir sipariş silinirse kalemleri de otomatik silinir (öksüz satır kalmaz).
- Servisler arası referanslar (ör. `orders.user_id`) uygulama katmanında
  yönetilir; fiziksel FK kurulmaz çünkü ilgili tablolar farklı veritabanlarındadır.

## 7. `decimal` ↔ `number` Dönüşümü

PostgreSQL `NUMERIC/DECIMAL` tipini TypeORM **string** olarak döndürür
(JavaScript `number`'ın 64-bit float hassasiyet kaybını önlemek için).
Bu projede para alanları (`price`, `amount`, `total_amount`, `unit_price`,
`line_total`) için entity'lerde bir `transformer` tanımlıdır: değer okunurken
`parseFloat` ile `number`'a çevrilir. Böylece uygulama kodu tutarlı biçimde
sayılarla çalışır.

## 8. Şema Yönetimi

Geliştirme kolaylığı için TypeORM `synchronize: true` ile çalışır — şema,
entity tanımlarından otomatik üretilir. Üretim ortamında bunun yerine
**migration** kullanılması önerilir (kontrollü, geri alınabilir şema değişikliği).

Sonraki doküman: [07 — Gözlemlenebilirlik](07-gozlemlenebilirlik.md)
