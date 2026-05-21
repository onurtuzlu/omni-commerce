# Omni - Commerce System — Dokümantasyon

Bu klasör projenin **her bileşenini** ayrıntılı olarak açıklar: ne işe yarar,
nasıl çalışır, neden böyle tasarlandı ve hangi proje gereksinimini karşılar.

## İçindekiler

| # | Doküman | Konu |
|---|---------|------|
| 01 | [Mimari](01-mimari.md) | Genel mimari, monorepo, TCP/Kafka haberleşme, istek akışları |
| 02 | [API Gateway](02-api-gateway.md) | Auth (JWT/bcrypt), rate limiting, exception filter, interceptor'lar |
| 03 | [Product Service](03-product-service.md) | Ürün CRUD, Redis cache, validation, TCP stok uçları |
| 04 | [Order Service & Saga](04-order-service-saga.md) | Saga Orchestration, telafi işlemleri, event-driven |
| 05 | [Payment Service & Circuit Breaker](05-payment-service-circuit-breaker.md) | Mock ödeme, Circuit Breaker (Closed/Open/Half-Open) |
| 06 | [Veri Modelleme](06-veri-modelleme.md) | 4 veritabanı, entity'ler, normalizasyon, index/FK |
| 07 | [Gözlemlenebilirlik](07-gozlemlenebilirlik.md) | JSON log, Prometheus metrics, OpenTelemetry tracing |
| 08 | [Kurulum & Çalıştırma](08-kurulum-calistirma.md) | Docker Compose, yerel geliştirme, Kubernetes |
| 09 | [Test Senaryoları](09-test-senaryolari.md) | Postman akışı, başarılı/başarısız senaryolar, CB tetikleme |

## Önerilen okuma sırası

İlk kez inceleyenler için: **01 → 02 → 03 → 04 → 05**, ardından **06 → 07**,
çalıştırmak için **08**, test etmek için **09**.

## Hızlı bakış

- **4 servis:** API Gateway + Product + Order + Payment
- **Haberleşme:** senkron **TCP**, asenkron **Kafka**
- **Veri:** her servise ayrı PostgreSQL veritabanı + Product için Redis cache
- **Dayanıklılık:** Saga Pattern (telafi işlemleri) + Circuit Breaker
- **Gözlemlenebilirlik:** JSON log + Prometheus/Grafana + OpenTelemetry/Jaeger
- **Dağıtım:** Docker Compose (yerel) + Kubernetes manifestleri

Kök dizindeki [README.md](../README.md) hızlı başlangıç ve özet sağlar;
bu klasör derinlemesine açıklama içindir.
