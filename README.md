# REDGUN

REDGUN, Sakarya Hendek Devlet Hastanesi Bilgi İşlem için geliştirilmiş Karmed HBYS asistanıdır. Karmed veritabanı şeması (EDMX), kılavuzlar ve geçmiş arıza kayıtları üzerinden Türkçe sohbet tabanlı yardım sunar; Karmed'a veya Oracle'a hiçbir bağlantısı yoktur (yalnızca güvenli SELECT sorguları üretir). PWA olarak telefona ve bilgisayara yüklenebilir. Hatırlatıcılar ve rutin görevler, uygulama kapalıyken de web push bildirimi olarak gelir.

Teknoloji: Next.js 16, PostgreSQL 17 + pgvector, Drizzle, AI SDK, Voyage AI embedding.

## Coolify ile kurulum

Uygulama (`app`) ve veritabanı (`db`, pgvector) aynı Coolify kaynağında **iki ayrı container** olarak çalışır. Veritabanı dışarıya açılmaz; kalıcı veri `redgun-pgdata` volume'ündedir.

1. **DNS:** `tamerhan.erkanerdem.online` için Coolify sunucusunun IP adresine bir A kaydı ekleyin.
2. **Coolify → Projects → (proje) → + New → Private Repository (GitHub App) / Public Repository** → `https://github.com/Optimus825482/redgun`, branch `main`.
3. **Build Pack:** `Docker Compose`. Base Directory `/`, Docker Compose Location `/docker-compose.yml`.
4. **Domains:** `app` servisine `https://tamerhan.erkanerdem.online:3000` yazın (`:3000` container içi porttur; dışarıdan normal 443 kullanılır, sertifikayı Coolify alır). `db` servisine alan adı vermeyin.
5. **Environment Variables:** Coolify `SERVICE_USER_POSTGRES`, `SERVICE_PASSWORD_POSTGRES`, `SERVICE_PASSWORD_64_APPSECRET` ve `SERVICE_REALBASE64_ENCKEY` değerlerini otomatik üretir ve saklar. İsterseniz `APP_DOMAIN` (varsayılan `tamerhan.erkanerdem.online`) ve `INITIAL_PASSWORD` (varsayılan `123456Aa`) değerlerini değiştirin.
   > `SERVICE_REALBASE64_ENCKEY` kurulumdan sonra **değiştirilmemeli**; kayıtlı API anahtarları bununla şifrelidir.
6. **Deploy.** İlk açılışta container kendiliğinden migrasyon, seed ve bilgi tabanı yüklemesini (2.727 Karmed tablosu + kılavuzlar) yapar; birkaç dakika sürebilir.
7. **Giriş:** `https://tamerhan.erkanerdem.online` — ilk şifre `123456Aa`, **Ayarlar → Güvenlik**'ten değiştirin.
8. **Ayarlar'da sırayla:** LLM sağlayıcısı ekle → model ekle ve test et → **Model Rolleri**'nde "Ana sohbet"e ata → **Embedding**'de Voyage AI anahtarını ve modelini ekleyip "Aktif yap" → (isteğe bağlı) Web Arama sağlayıcısı (anahtarsız DuckDuckGo varsayılan; Tavily/Brave/Exa/Serper/Jina ücretsiz kotalı, SearXNG kendi sunucun), asistan adı ve SOUL.
9. **Bildirimler:** Görevler → Hatırlatıcılar → "Bildirimleri aç" (her cihazda bir kez). iPhone/iPad'de önce Safari → Paylaş → Ana Ekrana Ekle.

### Alan adını değiştirme
Coolify'da `app` servisinin Domains alanını ve `APP_DOMAIN` değişkenini güncelleyip yeniden deploy edin. Kurulu PWA'nın yeni adresten tekrar yüklenmesi ve bildirimlerin yeniden açılması gerekir; veriler korunur.

### Şifre sıfırlama
Coolify → `app` container → Terminal:
```bash
npx tsx scripts/reset-password.mts
```
Şifre `INITIAL_PASSWORD` (varsayılan `123456Aa`) olur ve tüm oturumlar kapanır.

### Yedekleme ve geri yükleme
Coolify → `db` container → Terminal (ya da Coolify'ın zamanlanmış yedekleme özelliği):
```bash
pg_dump -U "$POSTGRES_USER" -Fc redgun > /tmp/redgun.dump               # yedek
pg_restore -U "$POSTGRES_USER" -d redgun --clean --if-exists /tmp/redgun.dump   # geri yükleme
```

## Coolify olmadan (düz Docker)
`docker-compose.yml` Coolify'ın değişkenlerini kullanır. Düz Docker Compose'ta aynı değişkenleri bir `.env` dosyasında verin (`SERVICE_USER_POSTGRES`, `SERVICE_PASSWORD_POSTGRES`, `SERVICE_PASSWORD_64_APPSECRET`, `SERVICE_REALBASE64_ENCKEY=$(openssl rand -base64 32)`) ve önüne HTTPS sağlayan bir ters vekil (Caddy, Nginx) koyun; PWA ve mikrofon HTTPS ister.

## Yerel geliştirme

```bash
cp .env.example .env.local     # DATABASE_URL'i yerel Postgres'e göre düzenleyin (pgvector gerekli)
npm install
npm run migrate
npm run seed
npm run kb:import-schema && npm run kb:ingest
npm run dev                    # http://localhost:3000
```

Diğer komutlar: `npm run icons` (PWA ikonları), `npm run typecheck`, `npm test`.
