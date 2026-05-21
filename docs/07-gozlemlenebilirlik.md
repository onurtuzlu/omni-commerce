# 07 — Gözlemlenebilirlik (Observability)

> Kaynak: `libs/common/src/observability/`, her servisin `health/` klasörü

**Gözlemlenebilirlik**, çalışan bir sistemin içeride ne yaptığını dışarıdan
anlayabilme yeteneğidir. Dağıtık sistemlerde — bir istek birden çok servisten
geçtiği için — bu kritik öneme sahiptir. Üç temel sütun vardır:

1. **Logs (Loglar)** — ne oldu?
2. **Metrics (Metrikler)** — ne kadar / ne sıklıkta?
3. **Traces (İzler)** — bir istek servisler arasında hangi yolu izledi?

## 1. Loglama — JSON / ELK Uyumlu

> Kaynak: `nestjs-pino`, `libs/common/src/interceptors/logging.interceptor.ts`

Tüm servisler `pino` tabanlı **yapılandırılmış JSON log** üretir. Her log
satırı tek bir JSON nesnesidir — bu format **ELK Stack** (Elasticsearch,
Logstash, Kibana) tarafından doğrudan ayrıştırılabilir.

Örnek log satırı:

```json
{"level":"info","time":1716315000000,"service":"api-gateway",
 "event":"http_request","method":"POST","path":"/orders",
 "statusCode":201,"durationMs":342,"userId":7}
```

- **`LoggingInterceptor`** her HTTP isteğini ve her TCP mesajını süresiyle
  birlikte loglar. Şartnamedeki "başarılı istekler loglanmalıdır" gereksinimini
  karşılar.
- **`AllExceptionsFilter`** her hatayı `event: "request_error"` / `"rpc_error"`
  olarak loglar.
- Saga orchestrator her adımı ve telafi işlemini ayrıntılı loglar — bir
  siparişin akışı loglardan adım adım izlenebilir.

Düz metin yerine JSON seçilmesinin nedeni: makine tarafından ayrıştırılabilir
olması; alanlara göre filtreleme/arama yapılabilmesi (ELK'de
`statusCode:500 AND service:order-service` gibi).

## 2. Metrikler — Prometheus

> Kaynak: `libs/common/src/observability/metrics.*`

Her servis `prom-client` ile metrik toplar ve **`GET /metrics`** ucundan
Prometheus formatında yayınlar.

Toplanan metrikler:

| Metrik | Tip | Açıklama |
|--------|-----|----------|
| `http_requests_total` | Counter | Toplam HTTP istek sayısı (method, route, status etiketli) |
| `http_request_duration_seconds` | Histogram | İstek süresi dağılımı |
| `process_*`, `nodejs_*` | Gauge/Counter | Varsayılan Node.js metrikleri (CPU, bellek, event loop...) |

Tüm metrikler `service` etiketiyle damgalanır — Prometheus'ta servise göre
ayrıştırılabilir. `MetricsInterceptor` her HTTP isteğini otomatik sayar.

### Akış

```mermaid
flowchart LR
  subgraph Servisler
    GW[api-gateway /metrics]
    PS[product-service /metrics]
    OS[order-service /metrics]
    PAY[payment-service /metrics]
  end
  PROM[Prometheus] -->|her 10sn scrape| GW
  PROM --> PS
  PROM --> OS
  PROM --> PAY
  GRAF[Grafana] -->|sorgu| PROM
```

- **Prometheus** (`infra/prometheus.yml`) 4 servisi her 10 saniyede bir
  scrape eder. UI: `http://localhost:9090`.
- **Grafana** (`http://localhost:3030`, admin/admin) Prometheus'u veri kaynağı
  olarak otomatik tanır (`infra/grafana/provisioning/`). Üzerine panolar
  (dashboard) eklenebilir.

## 3. Dağıtık İzleme — OpenTelemetry

> Kaynak: `libs/common/src/observability/tracing.ts`, her serviste `otel.ts`

**Dağıtık izleme**, tek bir kullanıcı isteğinin tüm servisler boyunca
yolculuğunu uçtan uca takip etmeyi sağlar. Örneğin bir `POST /orders`
isteğinin Gateway → Order → Product → Payment adımları tek bir **trace**
altında, her biri bir **span** olarak görülür.

- Her serviste `otel.ts`, `main.ts`'in **en başında** import edilir; böylece
  izleme SDK'sı diğer modüllerden önce başlar ve HTTP/DB/Kafka çağrılarını
  otomatik enstrümante eder.
- İzler **OTLP** protokolüyle bir toplayıcıya gönderilir. Docker Compose'da
  bu toplayıcı **Jaeger**'dır (UI: `http://localhost:16686`).
- İzleme **opt-in**'dir: yalnız `OTEL_ENABLED=true` iken çalışır. Docker
  Compose'da açıktır; yerel `nest start` ile varsayılan kapalıdır (collector
  zorunluluğunu kaldırır).

> Tasarım notu: OpenTelemetry'nin ağır paketleri webpack paketine girmesin
> diye `tracing.ts` bunları **dinamik olarak** yükler. Tüm OTel başlatması
> `try/catch` içindedir — izleme başlatılamasa bile servis normal çalışır.

## 4. Sağlık Kontrolleri (Health Checks)

Her servis bir **`GET /health`** ucu sunar:

```json
{ "status": "ok", "service": "order-service", "timestamp": "..." }
```

- Kubernetes `livenessProbe` ve `readinessProbe` bu ucu kullanır — sağlıksız
  pod yeniden başlatılır, hazır olmayan pod'a trafik gönderilmez.
- Docker Compose `healthcheck`'leri de bu ucu yoklar.
- **Payment Service'in `/health`'i ekstra bilgi verir:** Circuit Breaker'ın
  anlık durumunu (`CLOSED`/`OPEN`/`HALF_OPEN`) ve istatistiklerini (başarı,
  hata, red sayıları) raporlar — devrenin durumunu canlı izlemek için.

## 5. Özet — Hangi Soruya Hangi Araç?

| Soru | Araç |
|------|------|
| "Bu sipariş neden başarısız oldu?" | Loglar (Saga adımları + `failure_reason`) |
| "Sistem ne kadar yük altında?" | Metrikler (Prometheus/Grafana) |
| "İstek nerede yavaşladı?" | İzler (OpenTelemetry/Jaeger) |
| "Servis ayakta mı?" | Health check |
| "Circuit Breaker açık mı?" | `GET :3003/health` |

## 6. Karşılanan Gereksinimler

- ✅ ELK uyumlu JSON loglar (pino)
- ✅ Prometheus metrikleri + Grafana
- ✅ OpenTelemetry entegrasyonu (Jaeger)
- ✅ Global Interceptor ile istek loglama

Sonraki doküman: [08 — Kurulum & Çalıştırma](08-kurulum-calistirma.md)
