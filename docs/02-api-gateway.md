# 02 — API Gateway

> Kaynak: `apps/api-gateway/`

API Gateway sistemin **tek giriş kapısıdır**. Tüm dış istekler buradan geçer;
kimlik doğrulama, yetkilendirme, hız sınırlama, hata biçimleme ve loglama
bu serviste merkezîleştirilmiştir. İş mantığı içermez — istekleri doğru
mikroservise yönlendirir (proxy).

## 1. Sorumluluklar

1. **Kimlik doğrulama & kayıt** — JWT tabanlı register/login.
2. **Yetkilendirme** — korumalı uçlarda JWT guard.
3. **Rate limiting** — kullanıcı bazlı istek sınırlama.
4. **Yönlendirme (proxy)** — Product/Order servislerine TCP ile.
5. **Hata biçimleme** — tüm hatalar tek tip JSON.
6. **Event tüketimi** — Kafka sipariş event'lerini dinleyip loglama.
7. **Gözlemlenebilirlik** — `/metrics`, `/health`, JSON loglar.

## 2. Kimlik Doğrulama (Authentication)

> Kaynak: `apps/api-gateway/src/auth/`

### 2.1. Kayıt akışı — `POST /auth/register`

`AuthService.register()` (`auth/auth.service.ts`):

1. E-posta benzersizliği kontrol edilir; varsa `409 Conflict`.
2. Şifre **bcrypt** ile hash'lenir: `bcrypt.hash(password, 10)` (10 tur tuz).
   Düz şifre **asla** veritabanına yazılmaz.
3. Kullanıcı `users` tablosuna kaydedilir.
4. Bir JWT üretilir ve kullanıcı bilgisiyle döndürülür.

### 2.2. Giriş akışı — `POST /auth/login`

`AuthService.login()`:

1. E-postaya göre kullanıcı bulunur; yoksa `401`.
2. `bcrypt.compare(girilenSifre, hash)` ile şifre doğrulanır; eşleşmezse `401`.
3. Başarılıysa yeni JWT döner.

> Güvenlik notu: kullanıcı bulunamadığında da, şifre yanlış olduğunda da
> aynı `401 "E-posta veya sifre hatali"` mesajı döner — saldırganın hangi
> e-postaların kayıtlı olduğunu anlamasını zorlaştırır.

### 2.3. JWT yapısı

Üretilen token'ın gövdesi (payload):

```json
{ "sub": <userId>, "email": "<email>", "iat": ..., "exp": ... }
```

- `JWT_SECRET` ile imzalanır, `JWT_EXPIRES_IN` (varsayılan 1 saat) ile süreli.
- `JwtModule.registerAsync` ile yapılandırılır (`auth/auth.module.ts`).

### 2.4. Token doğrulama — `JwtStrategy` & `JwtAuthGuard`

- **`JwtStrategy`** (`auth/strategies/jwt.strategy.ts`): `Authorization: Bearer
  <token>` başlığından token'ı çıkarır, imzayı ve süresini doğrular,
  `validate()` ile `{ userId, email }` döndürür — bu nesne `request.user`'a yazılır.
- **`JwtAuthGuard`** (`auth/guards/jwt-auth.guard.ts`): Passport'un
  `AuthGuard('jwt')`'ını saran guard. Korumalı controller'lara
  `@UseGuards(JwtAuthGuard)` ile uygulanır.
- **`@CurrentUser()`** decorator'ı (`libs/common`): controller'da
  `request.user`'a kolay erişim sağlar — ör. `@CurrentUser('userId') id: number`.

`/auth/register` ve `/auth/login` herkese açıktır; `/products`, `/orders`
ve `/auth/profile` JWT ister.

## 3. Rate Limiting (Hız Sınırlama)

> Kaynak: `apps/api-gateway/src/auth/guards/user-throttler.guard.ts`

`@nestjs/throttler` kullanılır. Pencere ve limit `.env`'den gelir:
`THROTTLE_TTL` (varsayılan 60.000 ms) içinde `THROTTLE_LIMIT` (varsayılan 20) istek.

**Kullanıcı bazlı** olması için `UserThrottlerGuard`, `ThrottlerGuard`'ı
genişletir ve `getTracker()`'ı ezer:

- İstek bir JWT taşıyorsa → izleme anahtarı `user:<sub>` (token'ın payload'ı
  imza doğrulanmadan yalnızca anahtar üretmek için çözülür).
- Token yoksa (login/register gibi) → anahtar `ip:<adres>`.

Böylece oturum açmış her kullanıcının kendi kotası olur; anonim uçlar ise
IP bazlı korunur (brute-force'a karşı). Guard, `APP_GUARD` ile globaldir.

## 4. Global Exception Filter

> Kaynak: `libs/common/src/filters/all-exceptions.filter.ts`

`AllExceptionsFilter` tüm yakalanmamış hataları tek tip biçime indirger:

```json
{
  "success": false,
  "statusCode": 409,
  "message": "Bu e-posta adresi zaten kayitli",
  "error": "ConflictException",
  "path": "/auth/register",
  "timestamp": "2026-05-21T18:30:00.000Z"
}
```

Filtre **çift modludur**:

- **HTTP bağlamında** — yukarıdaki gövdeyi yazıp uygun HTTP kodunu döner.
- **RPC bağlamında** — hatayı normalize edip çağırana geri fırlatır
  (mikroservisten Gateway'e hata yolculuğu bu sayede bozulmaz).

Bir mikroservis `NotFoundException` fırlattığında, hata TCP üzerinden
serileşip Gateway'e ulaşır; Gateway'in filtresi onu tanıyıp doğru HTTP
yanıtına (`404`) çevirir.

## 5. Interceptor'lar

İki global interceptor `APP_INTERCEPTOR` ile bağlanır:

- **`LoggingInterceptor`** — her isteği işleyip süresiyle birlikte JSON loglar
  (`{ event: "http_request", method, path, statusCode, durationMs, userId }`).
  Şartnamedeki "başarılı istekler loglanmalıdır" gereksinimini karşılar.
- **`TransformInterceptor`** — başarılı HTTP yanıtlarını `{ success: true,
  statusCode, data, path, timestamp }` zarfına sarar. RPC bağlamında
  veriyi sarmaz (servisler arası akış ham veri taşır).

Ayrıca `ObservabilityModule`, HTTP metriklerini toplayan üçüncü bir
interceptor (`MetricsInterceptor`) ekler.

## 6. Yönlendirme (Proxy Controller'ları)

> Kaynak: `apps/api-gateway/src/products/`, `apps/api-gateway/src/orders/`

Gateway iş mantığı barındırmaz; isteği TCP ile ilgili servise iletir:

- `clients.module.ts` — `PRODUCT_SERVICE` ve `ORDER_SERVICE` adlı iki
  `ClientProxy` (TCP) global olarak kaydeder.
- `ProductsController` / `OrdersController` — bu istemcileri enjekte eder,
  gelen DTO'yu doğrular ve `client.send(pattern, payload)` ile yönlendirir.
- `OrdersController`, `userId`'yi JWT'den alıp (`@CurrentUser`) payload'a
  güvenli biçimde ekler — istemci kendi kimliğini söyleyemez.

## 7. Kafka Event Tüketimi

> Kaynak: `apps/api-gateway/src/events/events.controller.ts`

Gateway aynı zamanda bir **Kafka tüketicisidir**. `main.ts` içinde
`connectMicroservice` ile bir Kafka tüketicisi bağlanır. `EventsController`,
`@EventPattern` ile `order.created` / `order.completed` / `order.failed`
event'lerini dinler ve her birini ELK uyumlu JSON log olarak yazar.

Bu, **event-driven mimarinin tüketici tarafını** tamamlar: Order Service
üretir, Gateway tüketir.

## 8. Gözlemlenebilirlik

- **Loglama:** `nestjs-pino` ile tüm loglar tek satır **JSON** (ELK uyumlu).
- **Metrics:** `GET /metrics` — Prometheus formatında.
- **Health:** `GET /health` — Kubernetes probe'ları için.
- **Tracing:** `OTEL_ENABLED=true` ise OpenTelemetry izleri Jaeger'a gider.

## 9. Uç Listesi

| Method | Yol | Auth | Açıklama |
|--------|-----|------|----------|
| POST | `/auth/register` | — | Kayıt |
| POST | `/auth/login` | — | Giriş |
| GET | `/auth/profile` | JWT | Aktif kullanıcı |
| POST | `/products` | JWT | Ürün ekle |
| GET | `/products` | JWT | Ürünleri listele |
| GET | `/products/:id` | JWT | Ürün detayı |
| PATCH | `/products/:id/stock` | JWT | Stok güncelle |
| POST | `/orders` | JWT | Sipariş oluştur (Saga) |
| GET | `/orders` | JWT | Siparişlerim |
| GET | `/orders/:id` | JWT | Sipariş detayı |
| GET | `/health` | — | Sağlık |
| GET | `/metrics` | — | Prometheus metrikleri |

## 10. Önyükleme (`main.ts`)

Gateway **hibrit uygulamadır**: hem HTTP sunucusu hem Kafka tüketicisi.

1. `otel.ts` import edilir (izleme, diğer modüllerden önce).
2. `ValidationPipe` global olarak kurulur (`whitelist`, `transform`).
3. CORS açılır.
4. Kafka tüketici bağlanır → `startAllMicroservices()`.
5. HTTP `API_GATEWAY_PORT` (3000) dinlenir.

Sonraki doküman: [03 — Product Service](03-product-service.md)
