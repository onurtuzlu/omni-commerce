# 01 — Mimari

## 1. Genel Bakış

Omni - Commerce System, bir e-ticaret altyapısını **mikroservis mimarisiyle**
inşa eder. Tek bir büyük uygulama (monolit) yerine sistem; her biri kendi
sorumluluğuna, kendi veritabanına ve kendi yaşam döngüsüne sahip **4 bağımsız
servise** bölünmüştür.

Bu yaklaşımın kazandırdıkları:

- **Ölçeklenebilirlik:** Yük altındaki servis (ör. Order) tek başına çoğaltılabilir.
- **Dayanıklılık:** Bir servisin çökmesi tüm sistemi düşürmez (Circuit Breaker, telafi işlemleri).
- **Bağımsız geliştirme/dağıtım:** Her servis ayrı derlenir, ayrı konteynerlenir.

## 2. Servisler ve Sorumlulukları

| Servis | Sorumluluk | Veritabanı | Dış erişim |
|--------|-----------|-----------|-----------|
| **API Gateway** | Kimlik doğrulama, yetkilendirme, rate limiting, yönlendirme | `gateway_db` | HTTP :3000 (genel) |
| **Product Service** | Ürün CRUD, stok yönetimi, cache | `product_db` | yalnız TCP :4001 |
| **Order Service** | Sipariş + Saga orchestration | `order_db` | yalnız TCP :4002 |
| **Payment Service** | Ödeme + Circuit Breaker | `payment_db` | yalnız TCP :4003 |

**Önemli kural:** Tüm dış istekler yalnızca API Gateway üzerinden girer.
Product/Order/Payment servisleri dışarıya HTTP iş ucu açmaz; yalnızca TCP
mesajlaşmasıyla çağrılır (HTTP portları sadece `/health` ve `/metrics` içindir).

## 3. Monorepo Yapısı

Proje, NestJS'in **monorepo (workspace)** modunda tek bir Git deposudur.
Bu sayede 4 servis ortak kodu (`libs/common`) paylaşır ve tek `package.json`,
tek `tsconfig` ile yönetilir.

```
omni-commerce/
├── apps/                       # Çalıştırılabilir servisler
│   ├── api-gateway/
│   ├── product-service/
│   ├── order-service/
│   └── payment-service/
├── libs/
│   └── common/                 # Paylaşılan kütüphane (@app/common)
│       └── src/
│           ├── constants/      # Mesaj desenleri, Kafka topic sabitleri
│           ├── dto/            # Ortak veri sözleşmeleri
│           ├── filters/        # Global exception filter
│           ├── interceptors/   # Logging & Transform interceptor
│           ├── kafka/          # Kafka transport yardımcıları
│           ├── decorators/     # @CurrentUser
│           └── observability/  # Prometheus metrics, OTel tracing
├── k8s/                        # Kubernetes manifestleri
├── infra/                      # postgres init, prometheus, grafana
├── postman/                    # Postman collection
├── docker-compose.yml
├── Dockerfile                  # Tüm servisler için ortak çok aşamalı imaj
└── nest-cli.json               # Monorepo proje tanımları
```

`libs/common` koddan `@app/common` yol takma adıyla import edilir
(bkz. `tsconfig.json` → `paths`). Webpack derlemesinde bu kütüphane her
servisin paketine dahil edilir.

## 4. Servisler Arası Haberleşme

İki haberleşme biçimi vardır ve **bilinçli olarak ayrılmıştır**:

### 4.1. Senkron — TCP (`@nestjs/microservices`)

Çağıranın **anında yanıt beklediği** durumlarda kullanılır. İstek/yanıt modeli.

- **Gateway → Product/Order:** kullanıcı bir ürün ister, yanıtı hemen görmeli.
- **Order Saga → Product/Payment:** Saga adımları sırayla yürür; her adımın
  sonucu bir sonraki adımı belirler, dolayısıyla senkron olmalıdır.

Her servis bir TCP mikroservis dinleyicisi açar; çağrılar `@MessagePattern`
ile işaretlenmiş handler'lara gider.

### 4.2. Asenkron — Kafka

Çağıranın **yanıt beklemediği**, "olup bitti" türü bildirimler için kullanılır.

- **Order Service → Kafka:** sipariş tamamlandığında/başarısız olduğunda
  `order.created`, `order.completed`, `order.failed` event'leri yayınlanır.
- **Kafka → API Gateway:** Gateway bu event'leri tüketip ELK uyumlu log üretir.

Asenkron olması sayesinde: Kafka geçici olarak erişilemese bile sipariş
işlemi tamamlanır (event yayını başarısız olursa yutulur, akış kesilmez).

### 4.3. Mesaj Desenleri (sabitler)

Tüm desenler `libs/common/src/constants/messaging.constants.ts` içinde tanımlıdır:

| Pattern (TCP) | Yön | Açıklama |
|---------------|-----|----------|
| `product.create` / `findAll` / `findOne` / `updateStock` | Gateway → Product | Ürün CRUD |
| `product.checkStock` | Order → Product | Saga 1. adım |
| `product.decrementStock` | Order → Product | Saga 3. adım |
| `product.releaseStock` | Order → Product | Telafi (stok iade) |
| `order.create` / `findAll` / `findOne` | Gateway → Order | Sipariş işlemleri |
| `payment.process` | Order → Payment | Saga 2. adım |
| `payment.refund` | Order → Payment | Telafi (ödeme iadesi) |

| Topic (Kafka) | Yön | Açıklama |
|---------------|-----|----------|
| `order.created` / `order.completed` / `order.failed` | Order → Gateway | Sipariş yaşam döngüsü |

## 5. Bileşen Diyagramı

```mermaid
flowchart TB
  Client([İstemci])
  Client -->|HTTP + JWT| GW[API Gateway]

  subgraph Mikroservisler
    GW -->|TCP| PS[Product Service]
    GW -->|TCP| OS[Order Service]
    OS -->|TCP checkStock / decrementStock| PS
    OS -->|TCP process / refund| PAY[Payment Service]
  end

  OS -->|Kafka order.*| KAFKA{{Kafka}}
  KAFKA -->|consume| GW

  GW --> GDB[(gateway_db)]
  PS --> PDB[(product_db)]
  OS --> ODB[(order_db)]
  PAY --> PYDB[(payment_db)]
  PS --> REDIS[(Redis cache)]
```

## 6. İstek Akışı — Ürün Listeleme (basit, senkron)

```mermaid
sequenceDiagram
  participant C as İstemci
  participant GW as API Gateway
  participant PS as Product Service
  participant R as Redis
  participant DB as product_db

  C->>GW: GET /products (Bearer token)
  GW->>GW: JWT doğrula + rate limit
  GW->>PS: TCP product.findAll
  PS->>R: cache var mı?
  alt Cache HIT
    R-->>PS: ürün listesi
  else Cache MISS
    PS->>DB: SELECT * FROM products
    DB-->>PS: satırlar
    PS->>R: listeyi cache'le (TTL)
  end
  PS-->>GW: ürün listesi
  GW-->>C: 200 { success, data, ... }
```

## 7. İstek Akışı — Sipariş Oluşturma (Saga, en kritik akış)

```mermaid
sequenceDiagram
  participant C as İstemci
  participant GW as API Gateway
  participant OS as Order Service (Saga)
  participant PS as Product Service
  participant PAY as Payment Service
  participant K as Kafka

  C->>GW: POST /orders (items)
  GW->>OS: TCP order.create { userId, items }
  OS->>OS: PENDING sipariş kaydı

  Note over OS,PS: Adım 1 — Stok Kontrolü
  OS->>PS: product.checkStock
  PS-->>OS: { available, price }

  Note over OS,PAY: Adım 2 — Ödeme
  OS->>PAY: payment.process { amount }
  PAY-->>OS: { status: COMPLETED }

  Note over OS,PS: Adım 3 — Stok Düşümü
  OS->>PS: product.decrementStock
  PS-->>OS: { stock }

  OS->>OS: COMPLETED olarak kaydet
  OS-)K: order.created + order.completed
  K-)GW: event tüketilir (loglanır)
  OS-->>GW: sipariş (COMPLETED)
  GW-->>C: 201 { success, data: { status: COMPLETED } }
```

Herhangi bir adım başarısız olursa Saga **telafi işlemlerini** çalıştırır;
ayrıntı için bkz. [04 — Order Service & Saga](04-order-service-saga.md).

## 8. Konfigürasyon Yönetimi

Tüm ayarlar ortam değişkenleriyle yönetilir; hiçbir sır/host koda gömülmez.

- **Yerel geliştirme:** kök `.env` dosyası (`.env.example`'dan kopyalanır),
  host'lar `127.0.0.1`.
- **Docker Compose:** `docker-compose.yml` içindeki `x-common-env` bloğu,
  host'lar konteyner adları (`postgres`, `kafka`, `redis`...).
- **Kubernetes:** `ConfigMap` (gizli olmayan) + `Secret` (JWT, parola),
  host'lar Kubernetes Service adları.

Her serviste `@nestjs/config`'in `ConfigModule` modülü global olarak yüklenir
ve `ConfigService` ile değerlere erişilir.

## 9. Ortak Davranışlar (`libs/common`)

Dört servis de şu ortak parçaları paylaşır:

- **`AllExceptionsFilter`** — tüm hataları tek tip biçime indirger; hem HTTP
  hem RPC bağlamında çalışır.
- **`LoggingInterceptor`** — her isteği/mesajı süre bilgisiyle JSON loglar.
- **`TransformInterceptor`** — başarılı HTTP yanıtlarını `{ success, data, ... }`
  zarfına sarar (yalnız Gateway'de).
- **`ObservabilityModule`** — `/metrics` ucu ve otomatik HTTP metrikleri.

Sonraki doküman: [02 — API Gateway](02-api-gateway.md)
