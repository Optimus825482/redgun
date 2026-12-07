# REDGUN

REDGUN, Hendek Devlet Hastanesi Bilgi İşlem ekibi için geliştirilmiş Karmed HBYS asistanıdır. Karmed veritabanı şeması, kılavuzlar ve arıza kayıtları üzerinden sohbet tabanlı yardım sunar; kurulumdan sonra bir PWA olarak telefona/bilgisayara yüklenebilir. Asistanın adı ve kişiliği Ayarlar'dan (SOUL) değiştirilebilir.

Teknoloji: Next.js 16 (App Router), Postgres 17 + pgvector, Drizzle, Caddy (otomatik HTTPS).

## Sunucuya kurulum

Gereksinim: Docker + Docker Compose, 80/443 portları açık bir sunucu.

1. **DNS:** `tamerhan.erkanerdem.online` için sunucunun IP adresine bir **A kaydı** ekleyin.
2. **Depoyu alın** ve `.env` oluşturun:
   ```bash
   cp .env.example .env
   echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"
   echo "APP_SECRET=$(openssl rand -base64 48)"
   echo "ENCRYPTION_KEY=$(openssl rand -base64 32)"
   ```
   Çıkan değerleri `.env` dosyasına yazın. `DATABASE_URL` içindeki şifre `POSTGRES_PASSWORD` ile aynı olmalıdır:
   `postgres://redgun:<şifre>@db:5432/redgun`
3. **Başlatın:**
   ```bash
   docker compose up -d --build
   ```
   Uygulama açılışta migrasyon ve seed işlemlerini kendisi çalıştırır. Veritabanı dışarıya açılmaz.
4. **İlk kurulumda bilgi tabanını yükleyin:**
   ```bash
   docker compose exec app npx tsx scripts/import-edmx.mts
   docker compose exec app npx tsx scripts/ingest-docs.mts
   ```
   (Bu komutlar `npm run kb:import-schema` ve `npm run kb:ingest` ile aynı işi yapar; konteynerde `.env.local` olmadığından `tsx` doğrudan çağrılır.)
5. **Giriş:** `https://tamerhan.erkanerdem.online` adresini açın. İlk şifre `123456Aa`'dır; **Ayarlar → Güvenlik** bölümünden hemen değiştirin.
6. **Ayarlar'da sırayla:** LLM sağlayıcısı ekleyin → model seçin → Voyage embedding anahtarını ekleyin (bilgi tabanı araması için). İsterseniz asistanın adını ve SOUL'unu da buradan düzenleyin.

## Alan adını değiştirme

`.env` içinde `APP_DOMAIN` değerini güncelleyin, DNS A kaydını yeni alan adına yönlendirin ve `docker compose up -d` çalıştırın. Caddy sertifikayı otomatik alır.

## Şifre sıfırlama

Şifre unutulursa:
```bash
docker compose exec app npx tsx scripts/reset-password.mts
```

## Yedekleme ve geri yükleme

```bash
# Yedek
docker compose exec -T db pg_dump -U redgun -Fc redgun > redgun-$(date +%F).dump

# Geri yükleme (mevcut verinin üzerine yazar)
docker compose exec -T db pg_restore -U redgun -d redgun --clean --if-exists < redgun-YYYY-AA-GG.dump
```

## Yerel geliştirme

```bash
cp .env.example .env.local     # DATABASE_URL'i localhost'a çevirin
npm install
npm run migrate
npm run seed
npm run dev                    # http://localhost:3000
```

Diğer komutlar: `npm run kb:import-schema`, `npm run kb:ingest`, `npm run icons` (PWA ikonlarını yeniden üretir), `npm run typecheck`, `npm test`.
