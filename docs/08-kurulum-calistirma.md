# 08 — Kurulum & Çalıştırma

Projeyi çalıştırmanın üç yolu vardır. Hızlı başlamak için **Docker Compose**
önerilir.

## 1. Gereksinimler

| Yöntem | Gereksinim |
|--------|-----------|
| Docker Compose | Docker + Docker Compose |
| Yerel geliştirme | Node.js 18+, npm, ayrıca Docker (altyapı için) |
| Kubernetes | kubectl + bir küme (minikube / kind / Docker Desktop) |

## 2. Docker Compose ile Çalıştırma (önerilen)

Tek komut tüm yığını ayağa kaldırır:

```bash
cd omni-commerce
docker compose up --build
```

### Ne ayağa kalkar?

| Konteyner | Port (host) | Rol |
|-----------|-------------|-----|
| api-gateway | 3000 | Genel giriş kapısı |
| product-service | 3001 | health & metrics |
| order-service | 3002 | health & metrics |
| payment-service | 3003 | health & metrics |
| postgres | 5432 | 4 veritabanı |
| redis | 6379 | Cache |
| zookeeper / kafka | 9092 | Mesajlaşma |
| prometheus | 9090 | Metrik toplama |
| grafana | 3030 | Panolar (admin/admin) |
| jaeger | 16686 | İzleme arayüzü |

### Başlatma sırası

`docker-compose.yml`'deki `depends_on` + `healthcheck` tanımları sayesinde:

1. Önce zookeeper → kafka, postgres, redis ayağa kalkar ve **sağlıklı**
   olana kadar beklenir.
2. Ardından mikroservisler başlar.
3. Servisler ayrıca TypeORM (`retryAttempts: 10`) ve Kafka istemci yeniden
   denemeleriyle, altyapı geç hazır olsa bile kendini toparlar.

> İlk `up --build` imaj derlemesi nedeniyle birkaç dakika sürer. Servislerin
> başlangıçta birkaç kez yeniden başlaması (DB/Kafka beklerken) **normaldir**.

### Durdurma

```bash
docker compose down        # konteynerleri durdur
docker compose down -v     # veritabanı verileriyle birlikte sil
```

## 3. Yerel Geliştirme

Servisleri kendi makinenizde, altyapıyı Docker'da çalıştırma:

```bash
# 1) Sadece altyapı
docker compose up -d zookeeper kafka postgres redis

# 2) Bağımlılıklar ve ortam dosyası
npm install
cp .env.example .env

# 3) Her servis ayrı terminalde (sıra önemli değil, ama önce alt servisler mantıklı)
npm run start:product
npm run start:payment
npm run start:order
npm run start:gateway
```

`npm run start:*` komutları `--watch` modunda çalışır — kod değişince servis
otomatik yeniden derlenir.

> **Node sürümü:** Proje Node 18+ ile derlenir/çalışır. Sisteminizde nvm
> varsa `nvm use 18`.

## 4. Kubernetes ile Çalıştırma

### 4.1. İmajları derleyin

Manifestler `omni-commerce/<servis>:latest` imajlarını bekler. minikube
kullanıyorsanız önce `eval $(minikube docker-env)` çalıştırın, sonra:

```bash
docker build --build-arg APP_NAME=api-gateway     -t omni-commerce/api-gateway:latest .
docker build --build-arg APP_NAME=product-service -t omni-commerce/product-service:latest .
docker build --build-arg APP_NAME=order-service   -t omni-commerce/order-service:latest .
docker build --build-arg APP_NAME=payment-service -t omni-commerce/payment-service:latest .
```

Tek `Dockerfile`, `APP_NAME` build argümanıyla hangi servisi derleyeceğini belirler.

### 4.2. Manifestleri uygulayın

```bash
kubectl apply -f k8s/
```

Dosyalar `00`–`08` sıralıdır: namespace → config/secret → postgres → redis →
kafka → 4 servis.

### 4.3. Erişim

```bash
kubectl get pods -n omni-commerce          # durum
minikube service api-gateway -n omni-commerce --url   # Gateway URL'i
```

API Gateway `NodePort 30000` ile yayınlanır.

### 4.4. Servis Keşfi (Service Discovery)

Servisler birbirini **Kubernetes Service DNS** adlarıyla bulur. `ConfigMap`
içinde host'lar şöyle tanımlıdır:

```
PRODUCT_TCP_HOST = product-service
ORDER_TCP_HOST   = order-service
PAYMENT_TCP_HOST = payment-service
POSTGRES_HOST    = postgres
KAFKA_BROKERS    = kafka:29092
```

Bir pod `product-service` adını çözdüğünde, Kubernetes onu `product-service`
Service'inin arkasındaki sağlıklı pod'lardan birine yönlendirir.

### 4.5. Ölçekleme

Servisler durumsuz (stateless) olduğu için yatay ölçeklenebilir:

```bash
kubectl scale deployment/order-service --replicas=3 -n omni-commerce
```

App servisleri manifestlerde varsayılan `replicas: 2` ile gelir.

## 5. Ortam Değişkenleri (`.env`)

Tüm yapılandırma `.env` ile yönetilir (`@nestjs/config`). Önemli gruplar:

| Grup | Örnek anahtarlar |
|------|------------------|
| Auth | `JWT_SECRET`, `JWT_EXPIRES_IN` |
| PostgreSQL | `POSTGRES_HOST/PORT/USER/PASSWORD`, `*_DB_NAME` |
| Redis | `REDIS_HOST/PORT`, `REDIS_TTL` |
| Kafka | `KAFKA_BROKERS`, `KAFKA_CLIENT_ID` |
| Portlar | `API_GATEWAY_PORT`, `*_HTTP_PORT`, `*_TCP_PORT` |
| Rate limit | `THROTTLE_TTL`, `THROTTLE_LIMIT` |
| Payment/CB | `PAYMENT_FAILURE_RATE`, `CB_TIMEOUT`, `CB_ERROR_THRESHOLD`, `CB_RESET_TIMEOUT` |
| Observability | `OTEL_ENABLED`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `LOG_LEVEL` |

Tam liste için `.env.example` dosyasına bakın.

## 6. Derleme (Build)

```bash
npm run build          # 4 servisi de derler -> dist/apps/*/main.js
npm run build:gateway  # tek servis
```

## 7. Sorun Giderme

| Belirti | Olası neden / çözüm |
|---------|---------------------|
| Servis açılışta birkaç kez yeniden başlıyor | Postgres/Kafka henüz hazır değil — normaldir, kendini toparlar |
| `port is already allocated` | 3000–3003 / 5432 / 9092 portları başka süreçte — kapatın veya port değiştirin |
| Gateway `/orders` 500 dönüyor | Order/Product/Payment servisleri ayakta mı? `docker compose ps` |
| Kafka event'leri görünmüyor | Kafka sağlıklı mı? Event yayını best-effort'tur, sipariş yine de işlenir |
| Yerelde derleme hatası | Node 18+ kullanın |

Sonraki doküman: [09 — Test Senaryoları](09-test-senaryolari.md)
