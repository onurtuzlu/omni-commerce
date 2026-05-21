# 09 — Test Senaryoları

Bu doküman, sistemin uçtan uca nasıl test edileceğini — başarılı ve başarısız
yollar dahil — adım adım gösterir.

## 1. Postman ile

`postman/Omni-Commerce.postman_collection.json` dosyasını Postman'e import edin.
Koleksiyon değişkenleri (`token`, `productId`, `orderId`) test scriptleriyle
**otomatik** doldurulur.

**Önerilen sıra:**

1. `1. Auth → Register` (veya `Login`) — token otomatik kaydedilir
2. `2. Products → Create Product` — `productId` otomatik kaydedilir
3. `3. Orders → Create Order - Başarılı Akış` — `orderId` kaydedilir
4. Diğer istekler herhangi bir sırada

Koleksiyonu **Collection Runner** ile baştan sona da çalıştırabilirsiniz.

## 2. curl ile Tam Akış

Aşağıdaki adımlar Gateway `http://localhost:3000` üzerinden ilerler.

### Adım 1 — Kayıt ol ve token al

```bash
curl -s -X POST http://localhost:3000/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@test.com","fullName":"Demo","password":"Passw0rd!"}'
```

Yanıttaki `data.accessToken` değerini kopyalayın:

```bash
TOKEN="<accessToken>"
```

### Adım 2 — Ürün oluştur

```bash
curl -s -X POST http://localhost:3000/products \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"name":"Kablosuz Kulaklik","price":1299.90,"stock":50}'
```

Yanıttaki `data.id` → ürün id'si (örn. `1`).

### Adım 3 — Ürünleri listele (cache testi)

```bash
curl -s http://localhost:3000/products -H "Authorization: Bearer $TOKEN"
```

Bu isteği **iki kez** çalıştırın ve Product Service loglarına bakın:

- 1. çağrı → `Urun listesi: cache MISS - DB'den ...`
- 2. çağrı → `Urun listesi: cache HIT`

### Adım 4 — Sipariş oluştur (Saga — başarılı yol)

```bash
curl -s -X POST http://localhost:3000/orders \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"items":[{"productId":1,"quantity":2}]}'
```

Yanıttaki `data.status` ya `COMPLETED` ya da `FAILED` olur (mock ödeme %30
hata verir). Order Service logları Saga adımlarını gösterir:

```
Saga basladi -> order #1
Adim 1/3 OK - stok yeterli, toplam tutar: 2599.8
Adim 2/3 OK - odeme alindi: payment #1
Adim 3/3 OK - stok dusuldu
Saga TAMAMLANDI -> order #1 COMPLETED
```

## 3. Başarısız Senaryolar

### 3.1. Yetersiz stok (Adım 1'de durur)

```bash
curl -s -X POST http://localhost:3000/orders \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"items":[{"productId":1,"quantity":999999}]}'
```

Sonuç: sipariş `FAILED`, `failureReason` = "Yetersiz stok: ...". Stok
kontrolünde durduğu için **telafi gerekmez** (hiçbir şey değişmedi).

### 3.2. Ödeme reddi (Adım 2'de durur)

Mock ödeme rastgele başarısız olur. Birkaç sipariş oluşturun; bir kısmı
`FAILED / "Odeme reddedildi"` dönecektir. Bu durumda da telafi gerekmez
(stok henüz düşülmemiştir).

### 3.3. Telafinin tetiklenmesi (Adım 3'te durur)

Stok düşümü, kontrol ile düşüm arasında stok tükenirse başarısız olur. Bu
durumda Saga **telafi** çalıştırır: alınan ödeme iade edilir. Order Service
loglarında görürsünüz:

```
Saga HATASI -> order #X: Yetersiz stok ...
Telafi calisti -> payment #Y iadesi
Saga sonu -> order #X FAILED
```

İlgili ödeme kaydının durumu `REFUNDED` olur.

## 4. Circuit Breaker'ı Tetikleme

Devrenin `OPEN` duruma geçişini gözlemlemek için:

1. Hata oranını yükseltin — `.env` (veya compose) içinde
   `PAYMENT_FAILURE_RATE=0.9` yapıp Payment Service'i yeniden başlatın.
2. Arka arkaya **birçok sipariş** oluşturun (5–10 istek).
3. Payment Service loglarında durum geçişini görün:
   ```
   Devre durumu -> OPEN (odemeler gecici olarak durduruldu)
   Istek reddedildi -> devre OPEN, saglayiciya gidilmedi
   ```
4. Anlık durumu sorgulayın:
   ```bash
   curl -s http://localhost:3003/health
   ```
   ```json
   { "status":"ok", "service":"payment-service",
     "circuitBreaker": { "state":"OPEN", "stats": { "failures":6, "rejects":4 } } }
   ```
5. `CB_RESET_TIMEOUT` (varsayılan 10 sn) sonrası durum `HALF_OPEN`'a,
   başarılı bir deneme sonrası `CLOSED`'a döner.

## 5. Gözlemlenebilirlik Kontrolleri

| Ne | Nasıl |
|----|-------|
| Servis ayakta mı | `curl http://localhost:3000/health` |
| Prometheus metrikleri | `curl http://localhost:3000/metrics` |
| Prometheus UI | `http://localhost:9090` → `http_requests_total` sorgula |
| Grafana | `http://localhost:3030` (admin/admin) |
| Jaeger izleri | `http://localhost:16686` (OTEL_ENABLED=true ise) |
| JSON loglar | `docker compose logs -f order-service` |

## 6. Hata Yanıtı Formatı

Tüm hatalar tek tip döner — örn. token olmadan korumalı uca istek:

```bash
curl -s http://localhost:3000/products
```
```json
{
  "success": false,
  "statusCode": 401,
  "message": "Unauthorized",
  "error": "UnauthorizedException",
  "path": "/products",
  "timestamp": "2026-05-21T18:45:00.000Z"
}
```

## 7. Rate Limiting Testi

Aynı kullanıcıyla `THROTTLE_TTL` (60 sn) içinde `THROTTLE_LIMIT`'ten (20)
fazla istek atın — fazlası `429 Too Many Requests` döner:

```bash
for i in $(seq 1 25); do
  curl -s -o /dev/null -w "%{http_code}\n" \
    http://localhost:3000/products -H "Authorization: Bearer $TOKEN"
done
```

İlk 20 istek `200`, sonrakiler `429` döner.

---

Bu, dokümantasyon setinin son bölümüdür. Mimari için
[01 — Mimari](01-mimari.md)'ye dönebilirsiniz.
