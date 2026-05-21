# Omni - Commerce System

Ölçeklenebilir, dayanıklı ve gözlemlenebilir bir e-ticaret altyapısı.
**NestJS** ile mikroservis mimarisinde geliştirilmiş bitirme projesi.

API Gateway + 3 mikroservis, servis başına ayrı PostgreSQL veritabanı,
Kafka ile asenkron / TCP ile senkron haberleşme, Saga Pattern, Circuit Breaker,
Redis cache ve Prometheus/Grafana/OpenTelemetry gözlemlenebilirlik katmanı.

> 📚 **Ayrıntılı dokümantasyon:** Her bileşenin ne işe yaradığı, nasıl ve neden
> böyle çalıştığı [`docs/`](docs/README.md) klasöründe adım adım açıklanmıştır
> (mimari, her servis, Saga, Circuit Breaker, veri modelleme, gözlemlenebilirlik,
> kurulum, test senaryoları).

---

## 📐 Mimari

```mermaid
flowchart LR
  Client([İstemci])
  Client -->|HTTP/JWT| GW[API Gateway :3000]

  GW -->|TCP| PS[Product Service :4001]
  GW -->|TCP| OS[Order Service :4002]

  OS -->|TCP| PS
  OS -->|TCP| PAY[Payment Service :4003]
  OS -.->|Kafka order.*| GW

  GW --> GDB[(gateway_db)]
  PS --> PDB[(product_db)]
  OS --> ODB[(order_db)]
  PAY --> PYDB[(payment_db)]
  PS --> REDIS[(Redis)]
```

- **Senkron iletişim:** Gateway → servisler ve Saga adımları **TCP** (`@nestjs/microservices`)
- **Asenkron iletişim:** Sipariş yaşam döngüsü olayları **Kafka** (`order.created`, `order.completed`, `order.failed`)
- **Database per Service:** Her servis kendi PostgreSQL veritabanına sahiptir
- **Tek giriş kapısı:** Tüm dış istekler API Gateway üzerinden geçer

---

## 🧱 Teknoloji Yığını

| Alan | Teknoloji |
|------|-----------|
| Framework | NestJS 10 (TypeScript), monorepo |
| Veritabanı | PostgreSQL + TypeORM |
| Mesajlaşma | Kafka (kafkajs), TCP |
| Cache | Redis (ioredis) |
| Auth | JWT (`@nestjs/jwt`, passport-jwt), bcrypt |
| Rate Limiting | `@nestjs/throttler` (kullanıcı bazlı) |
| Dayanıklılık | Saga Orchestration, Circuit Breaker (opossum) |
| Gözlemlenebilirlik | Prometheus (prom-client), Grafana, OpenTelemetry, JSON log (pino) |
| Doğrulama | class-validator + DTO |
| Konteynerleştirme | Docker, Docker Compose, Kubernetes |

---

## 📁 Proje Yapısı

```
omni-commerce/
├── apps/
│   ├── api-gateway/        # Giriş kapısı: Auth, Rate Limit, proxy, Kafka consumer
│   ├── product-service/    # Ürün CRUD + Redis cache
│   ├── order-service/      # Saga Orchestration (projenin kalbi)
│   └── payment-service/    # Mock ödeme + Circuit Breaker
├── libs/
│   └── common/             # Ortak: filtreler, interceptor'lar, DTO, sabitler, observability
├── k8s/                    # Kubernetes manifestleri
├── infra/                  # postgres init, prometheus, grafana provisioning
├── postman/                # Postman collection
├── docker-compose.yml
└── Dockerfile              # Tüm servisler için ortak çok aşamalı imaj
```

---

## ✅ Gereksinimler

- **Docker + Docker Compose** (önerilen çalıştırma yöntemi)
- Yerel geliştirme için: **Node.js 18+** ve npm
- Kubernetes denemek için: **kubectl** + bir küme (minikube / kind / Docker Desktop)

---

## 🚀 Çalıştırma — Docker Compose (önerilen)

Tüm yığını (Kafka, Postgres, Redis, Prometheus, Grafana, Jaeger + 4 servis) ayağa kaldırır:

```bash
docker compose up --build
```

İlk açılış imaj derlemesi nedeniyle birkaç dakika sürer. Servisler altyapı
hazır olana kadar (healthcheck) bekler.

| Servis | Adres |
|--------|-------|
| API Gateway | http://localhost:3000 |
| Product Service (health/metrics) | http://localhost:3001 |
| Order Service (health/metrics) | http://localhost:3002 |
| Payment Service (health/metrics) | http://localhost:3003 |
| Prometheus | http://localhost:9090 |
| Grafana | http://localhost:3030 (admin / admin) |
| Jaeger UI | http://localhost:16686 |

Durdurma: `docker compose down` &nbsp;|&nbsp; verilerle birlikte: `docker compose down -v`

---

## 🛠️ Çalıştırma — Yerel Geliştirme

1. Altyapıyı başlatın (sadece Kafka/Postgres/Redis):

```bash
docker compose up -d zookeeper kafka postgres redis
```

2. Bağımlılıkları kurun ve `.env` hazırlayın:

```bash
npm install
cp .env.example .env   # gerekiyorsa düzenleyin
```

3. Her servisi ayrı bir terminalde başlatın:

```bash
npm run start:product
npm run start:payment
npm run start:order
npm run start:gateway
```

> Not: `.env` varsayılanları yerel çalıştırma için `127.0.0.1` host'larını kullanır.

---

## ☸️ Çalıştırma — Kubernetes

1. Servis imajlarını derleyin (örnek; minikube için `eval $(minikube docker-env)` sonrası):

```bash
docker build --build-arg APP_NAME=api-gateway     -t omni-commerce/api-gateway:latest .
docker build --build-arg APP_NAME=product-service -t omni-commerce/product-service:latest .
docker build --build-arg APP_NAME=order-service   -t omni-commerce/order-service:latest .
docker build --build-arg APP_NAME=payment-service -t omni-commerce/payment-service:latest .
```

2. Manifestleri uygulayın (dosyalar sıralı isimlendirilmiştir):

```bash
kubectl apply -f k8s/
```

3. Erişim: API Gateway `NodePort 30000` üzerinden yayınlanır.

```bash
kubectl get pods -n omni-commerce
# minikube: minikube service api-gateway -n omni-commerce --url
```

Servisler birbirini **Kubernetes Service DNS** adlarıyla bulur
(`product-service`, `order-service`, `payment-service`, `postgres`, `kafka`, `redis`).
Ölçekleme: `kubectl scale deployment/order-service --replicas=3 -n omni-commerce`

---

## 🔌 API Uçları

Tüm uçlar API Gateway (`http://localhost:3000`) üzerindendir.

| Method | Yol | Auth | Açıklama |
|--------|-----|------|----------|
| POST | `/auth/register` | — | Kayıt (bcrypt + JWT) |
| POST | `/auth/login` | — | Giriş |
| GET | `/auth/profile` | JWT | Aktif kullanıcı |
| POST | `/products` | JWT | Ürün ekle |
| GET | `/products` | JWT | Ürünleri listele (Redis cache) |
| GET | `/products/:id` | JWT | Ürün detayı |
| PATCH | `/products/:id/stock` | JWT | Stok güncelle |
| POST | `/orders` | JWT | Sipariş oluştur (Saga) |
| GET | `/orders` | JWT | Siparişlerim |
| GET | `/orders/:id` | JWT | Sipariş detayı |
| GET | `/health` | — | Sağlık kontrolü |
| GET | `/metrics` | — | Prometheus metrikleri |

Korumalı uçlar için: `Authorization: Bearer <token>`

---

## 🔄 Saga Pattern (Order Service)

Bir sipariş oluşturulduğunda **Orchestration** tabanlı Saga çalışır:

```
1. Stok Kontrolü   →  Product Service (product.checkStock)
2. Ödeme           →  Payment Service (payment.process)  ── Circuit Breaker korumalı
3. Stok Düşümü     →  Product Service (product.decrementStock)
```

Herhangi bir adım başarısız olursa **Compensating Transaction** (telafi)
işlemleri **ters sırada** çalışır:

- Stok düşümü başarısız → ödeme iadesi (`payment.refund`) + düşülen stoklar geri yüklenir (`product.releaseStock`)
- Ödeme başarısız → telafi gerekmez (stok henüz düşülmedi), sipariş `FAILED`
- Stok kontrolü başarısız → telafi gerekmez, sipariş `FAILED`

Sonuç ne olursa olsun siparişin durumu Kafka'ya event olarak yayınlanır
(`order.created`, `order.completed`, `order.failed`); Gateway bu eventları
tüketip ELK uyumlu JSON log üretir.

---

## 🛡️ Circuit Breaker (Payment Service)

Mock ödeme sağlayıcısı (`PaymentGatewayMock`) yapılandırılabilir hata oranıyla
(`PAYMENT_FAILURE_RATE`, varsayılan %30) gerçek bir 3. parti bağımlılığı simüle eder.

`opossum` ile uygulanan Circuit Breaker üç durumda çalışır:

- **CLOSED** — normal; istekler sağlayıcıya gider
- **OPEN** — hata eşiği aşıldı; istekler sağlayıcıya hiç gitmeden hızlıca reddedilir
- **HALF-OPEN** — `resetTimeout` sonrası tek deneme; başarılıysa CLOSED'a döner

Anlık durum: `GET http://localhost:3003/health`

---

## 📊 Gözlemlenebilirlik

- **Loglama:** Tüm servisler ELK uyumlu **JSON log** üretir (pino). İstekler `LoggingInterceptor` ile loglanır.
- **Metrics:** Her servis `/metrics` ucundan Prometheus formatında metrik yayınlar; Prometheus toplar, Grafana görselleştirir.
- **Tracing:** OpenTelemetry entegrasyonu mevcuttur. Docker Compose'da `OTEL_ENABLED=true` ile Jaeger'a trace gönderilir (UI: `:16686`). Yerelde varsayılan kapalıdır.

---

## 🗄️ Veri Modelleme

Her servis kendi PostgreSQL veritabanına sahiptir (Database per Service):

| Veritabanı | Tablolar |
|------------|----------|
| `gateway_db` | `users` |
| `product_db` | `products` |
| `order_db` | `orders`, `order_items` |
| `payment_db` | `payments` |

- **Normalizasyon:** Tüm tablolar 3NF'e uygundur — atomik değerler (1NF),
  tek kolonlu birincil anahtar (2NF), geçişli bağımlılık yok (3NF).
- **Index:** `users.email` (unique), `products.name`, `orders.user_id`,
  `order_items.order_id`, `payments.order_id`.
- **ForeignKey:** `order_items.order_id → orders.id` (ON DELETE CASCADE).
  Servisler arası referanslar (ör. `orders.user_id`) mantıksaldır —
  DB-per-service gereği fiziksel FK kurulmaz.

Şema TypeORM entity'lerinden üretilir. Ayrıntı (DDL dahil):
[docs/06-veri-modelleme.md](docs/06-veri-modelleme.md)

---

## 📮 Postman

`postman/Omni-Commerce.postman_collection.json` dosyasını Postman'e import edin.

Önerilen sıra: **Register/Login → Create Product → Create Order**.
Test scriptleri `token`, `productId` ve `orderId` değerlerini otomatik
koleksiyon değişkenlerine yazar; manuel kopyalama gerekmez.

---

## 📋 Proje Gereksinimleri Karşılığı

| Gereksinim | Karşılığı |
|------------|-----------|
| Monorepo | NestJS workspace — `apps/` + `libs/common` |
| Database per Service | 4 ayrı PostgreSQL veritabanı |
| Veri Modelleme (Normalizasyon / Index / FK) | 3NF tablolar, index'ler, `order_items → orders` FK |
| Kafka (asenkron) | Sipariş eventları — `order-service` → `api-gateway` |
| TCP (senkron) | Gateway → servisler ve Saga adımları |
| ConfigModule + .env | Tüm servislerde `@nestjs/config` |
| JWT + bcrypt | `api-gateway/auth` |
| Rate Limiting | `UserThrottlerGuard` (kullanıcı bazlı) |
| Global Exception Filter + Interceptor | `libs/common` — `AllExceptionsFilter`, `Logging/Transform` |
| Observability | Prometheus + Grafana + OpenTelemetry + JSON log |
| Caching | Product Service — Redis |
| Validation | class-validator + DTO |
| Saga (Orchestration) + Compensation | `order-service/saga` |
| Event-Driven | Kafka `order.*` eventları |
| Circuit Breaker | `payment-service` — opossum |
| Kubernetes + Servis Keşfi | `k8s/` — Service DNS |
| Docker Compose | `docker-compose.yml` |
| Postman Collection | `postman/` |
