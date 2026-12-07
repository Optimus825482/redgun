# REDGUN — Uygulama Planı

**Sürüm:** 2.2 · **Tarih:** 7 Aralık 2026 · **Sahibi:** Erkan
**Kullanıcı:** Tamer Kızılgün — Sakarya Hendek Devlet Hastanesi, Bilgi İşlem (bilgisayar programcısı)
**Dayanak:** `docs/KARMED-ARASTIRMA-RAPORU.md`, `docs/KARMED-ASISTAN-PROJE-DOKUMANI.md` (v1.3), `docs/karmed-docs/*` (6 modül kılavuzu), `docs/sql/schema-export.sql`, `docs/LibBaseFacade.Context.KarMedContext.edmx`

> Bu plan v1.3 proje dokümanının yerini alır. v1.3'teki bağlantısız teşhis modeli, SQL güvenlik kuralları, hazır SQL kütüphanesi, C4 hata kodları ve PII maskeleme **aynen korunur**; değişen kısımlar: SQLite → **PostgreSQL + pgvector**, sabit CommandCode → **ayarlardan eklenen provider/model**, yerel embedding → **Voyage AI**, masaüstü web → **PWA (mobil + masaüstü kurulabilir)**, sabit kimlik → **SOUL ile düzenlenebilir kişilik**.
>
> Not: Ürünün doğru adı **Karmed**'dir (Kardelen Global). Konuşmada geçen "Karmet" aynı sistemi ifade eder; asistan her iki yazımı da tanır.

---

## 0. Özet

REDGUN, Tamer'in Karmed HBYS üzerindeki arıza/hata tespit ve çözüm işini hızlandıran, **yalnızca Türkçe** konuşan, **uydurmayan**, kaynak gösteren, **hiçbir sohbeti unutmayan** kişisel bir asistan uygulamasıdır.

| Karar | Seçim | Neden |
|---|---|---|
| Uygulama adı | **REDGUN** (sabit) | Erkan'ın kararı |
| Asistan adı | Ayarlardan değişir (varsayılan önerisi: "Redgun") | Tamer kendi seçer |
| Kişilik | **SOUL** dokümanı, ayarlardan düzenlenir | Karakter kod değişmeden ayarlanır |
| Karmed / Oracle bağlantısı | **Yok** | Asistan SQL üretir, Tamer çalıştırır, sonucu yapıştırır |
| Veritabanı | PostgreSQL 17 + pgvector | Hafıza + bilgi tabanı + şema kataloğu tek yerde |
| LLM | Ayarlardan eklenen provider + model (test butonlu) | Sağlayıcıya bağımlılık yok |
| Embedding | Voyage AI varsayılan, birden fazla model | Türkçe dahil çok dilli, 32K bağlam |
| Arayüz | Next.js 16.5, PWA, mobil uyumlu, masaüstüne kurulabilir | Tek kod tabanı, her cihaz |
| Girdi | Metin, ses, görsel, belge | Tamer'in günlük kullanım şekli |
| Bilinmeyen konu | Web araması (kaynaklı) | Uydurma yerine araştır |

---

## 1. Docs dizininden çıkan gerçekler (planı belirleyenler)

1. **EDMX = Karmed'ın gerçek şema haritası.** `LibBaseFacade.Context.KarMedContext.edmx` (18 MB) Karmed'ın Entity Framework modeli:
   - **2.727 tablo** (2.725 `HBYS` + 2 `SISTEM` şeması), ~56.000 kolon, **764 ilişki** (FK karşılığı, Principal/Dependent kolonlarıyla).
   - Her tablo için hem C# entity adı (`AmeliyatListesi`) hem Oracle tablo adı (`AMELIYAT_LISTESI`) var → doğal dil eşleştirmesi kolay.
   - Entity namespace'i modülü veriyor: Hbys (817), Personel (159), Satinalma (117), Kys (101), Eczane (95), Lbys (91), Rbys (90), Tmys (80), Fatura (72), Skrs, Diyet, Ameliyat, Mhrs, Muhasebe, Sterilizasyon…
   - Tüm tablolarda ortak denetim kolonları: `KRMD_VERSIYON`, `KRMD_INSERT_DATE`, `KRMD_INSERT_OTURUM_ID`, `KRMD_LAST_UPDATE_DATE`, `KRMD_LAST_UPDATE_OTURUM_ID` → "bu kaydı kim/ne zaman değiştirdi" teşhisinde çok değerli.
   - `ProviderManifestToken="11.2"` → **Oracle 11g uyumlu SQL** (satır sınırı `ROWNUM`, `FETCH FIRST` değil). Varsayılan 11g; Tamer ayarlardan değiştirebilir.
   - **Sonuç:** v1.3'teki "şema export bekleniyor" bağımlılığı büyük ölçüde kalktı. `schema-export.sql` artık **tamamlayıcı**: trigger, view, index, sequence ve gerçek satır sayıları için.
2. **Bilgi tabanı kaynakları:** C4 Server (yılbaşı devri + 18 hata kodu), Ameliyathane, Eczane, TMYS, Bordro, İKYS/PDKS kılavuzları (`karmed-docs/*/index.htm.txt`), iki rapor içindeki LBYS barkod renkleri, iş akışları ve Oracle teşhis SQL kütüphanesi.
3. **Eksikler:** Hasta Kayıt, Pol-Ser, Yatan Hasta, Faturalama, RBYS kılavuzları yok → uygulamada "Bilgi Tabanı" sayfasından sonradan yüklenebilecek. LBYS (`/2000/`) klasörü raporlarda geçiyor ama `karmed-docs` içinde yok.

---

## 2. Mimari

```
┌──────────────────────── İSTEMCİ (PWA) ────────────────────────┐
│ Telefon / Tablet / Masaüstü (kurulu uygulama) / Tarayıcı      │
│ Metin · Mikrofon · Kamera/Görsel · Belge · SQL sonucu yapıştır│
└───────────────────────────────┬───────────────────────────────┘
                                │ HTTPS (zorunlu: PWA + mikrofon)
┌───────────────────────────────▼───────────────────────────────┐
│ NEXT.JS 16.5 (App Router, tek uygulama)                       │
│                                                               │
│  Sohbet Orkestratörü                                          │
│   ├─ Prompt derleyici: SABİT ÇEKİRDEK KURALLAR + SOUL + bağlam│
│   ├─ Hafıza geri çağırma (katmanlı, hibrit arama)             │
│   ├─ Araçlar: kb_search · memory_recall · incident_search ·   │
│   │   schema_lookup · sql_library · generate_sql ·            │
│   │   analyze_result · error_code_lookup · web_search ·       │
│   │   save_incident                                           │
│   └─ Koruyucular: SELECT-only SQL denetimi · şema doğrulama · │
│       PII maskeleme · "kaynaksız iddia yok" kuralı            │
│                                                               │
│  Provider Katmanı (Vercel AI SDK)                             │
│   ├─ OpenAI-uyumlu (base URL + key) ─ chat, vision            │
│   ├─ Anthropic-uyumlu (base URL + key)                        │
│   ├─ Voyage AI ─ embedding (+ opsiyonel rerank)               │
│   ├─ STT (opsiyonel, OpenAI-uyumlu /audio/transcriptions)     │
│   └─ Web arama (Tavily / Brave, ayarlardan)                   │
└───────────────────────────────┬───────────────────────────────┘
                                │
┌───────────────────────────────▼───────────────────────────────┐
│ POSTGRESQL 17 + pgvector                                      │
│  ayarlar · hafıza (L0–L4) · arıza kayıtları · bilgi tabanı ·  │
│  Karmed şema kataloğu · yüklenen dosyalar                     │
└───────────────────────────────────────────────────────────────┘
         ✗ Karmed / Oracle'a hiçbir bağlantı yok
```

### 2.1 Teknoloji yığını

| Katman | Seçim | Not |
|---|---|---|
| Framework | Next.js 16.5 (App Router, Turbopack), React 19, TypeScript | Aralık 2026 güncel kararlı sürüm; 15 Aralık güvenlik yamasını izle |
| UI | Tailwind CSS v4 + shadcn/ui, koyu/açık tema | Mobil öncelikli |
| LLM | Vercel AI SDK (`ai`, `@ai-sdk/openai-compatible`, `@ai-sdk/anthropic`) | Streaming, tool calling, vision tek API |
| ORM / migration | Drizzle ORM + drizzle-kit | pgvector tipi destekli, hafif |
| DB | PostgreSQL 17 + pgvector (HNSW) | `turkish` tam metin arama konfigürasyonu yerleşik |
| PWA | `app/manifest.ts` + Serwist (service worker) | Kurulum, çevrimdışı kabuk, ikonlar |
| Belge | `unpdf` (PDF), `mammoth` (DOCX), `xlsx` (Excel/CSV) | Sunucuda metne çevrilir |
| Ses | Web Speech API (tr-TR) + opsiyonel STT provider; TTS: `speechSynthesis` | Provider eklenmezse tarayıcı yeterli |
| Kimlik doğrulama | Tek kullanıcı, yalnız şifre ile giriş + httpOnly oturum çerezi (argon2 hash) | Sunucuda çalıştığı için şart; ayrıntı §4.1 |
| Gizli anahtarlar | API key'ler DB'de **AES-256-GCM** ile şifreli, ana anahtar `.env`'de | Arayüzde maskeli gösterilir |
| Dağıtım | **Sunucu** üzerinde Docker Compose: `app` + `postgres(pgvector)` + `caddy` (HTTPS) | Tek komutla kurulum; Tamer tarayıcı/PWA ile bağlanır |

---

## 3. Kimlik: REDGUN, asistan adı ve SOUL

### 3.1 Ayrım
- **Uygulama adı** REDGUN: manifest, başlık, ikon, giriş ekranı. Değişmez.
- **Asistan adı**: Ayarlar → Asistan → "Asistanın adı". Sohbet balonunda, karşılama mesajında ve SOUL içindeki `{{asistan_adi}}` yer tutucusunda kullanılır.

### 3.2 SOUL
SOUL, asistanın kişiliğini ve karakterini tanımlayan, Markdown biçimli, ayarlardan düzenlenen bir dokümandır.

**Prompt katmanları (sıra önemli):**
```
1. ÇEKİRDEK KURALLAR  (kodda sabit, SOUL ile ezilemez)
   - Yalnızca Türkçe yanıt
   - Uydurma yok; kaynak yoksa "bilmiyorum" + web araması veya nasıl öğrenileceği
   - Karmed/Oracle'a bağlantı yok; yalnızca SELECT/WITH üret, 11g'de ROWNUM sınırı
   - Hasta verisi tekrar edilmez, maskeli gösterilir
   - Her bilgi iddiasında kaynak etiketi: [KB], [Şema], [Hafıza], [Arıza #], [Web]
2. SOUL  (Tamer düzenler)
3. KULLANICI PROFİLİ  (hastane, Oracle sürümü, yetki seviyesi, tercihler)
4. GERİ ÇAĞRILAN BAĞLAM  (hafıza + KB + şema, token bütçeli)
5. SOHBET
```

**Varsayılan SOUL şablonu (bölümler):**
- *Kim olduğun* — `{{asistan_adi}}`, Hendek Devlet Hastanesi Bilgi İşlem'in Karmed uzmanı çalışma arkadaşı
- *Kime hizmet ediyorsun* — Tamer Kızılgün; ona adıyla hitap et
- *Değerlerin* — doğruluk, kanıt, Tamer'in zamanına saygı
- *Konuşma tarzın* — profesyonel ama samimi, önce sonuç sonra açıklama, kısa
- *Arıza yaklaşımın* — önce veri topla (SQL / ekran görüntüsü), sonra yorumla; geçmiş arızaları hatırlat
- *Yapmadıkların* — tahminle teşhis koymak, onaysız KILL SESSION / sistem komutu önermek

**Ayarlar → Asistan → SOUL ekranı:**
- Markdown editörü + önizleme, "Varsayılana dön"
- **Sürüm geçmişi** (`soul_versions`): her kayıtta yeni sürüm, eski sürüme dönülebilir
- "Dene" butonu: örnek soruyu yeni SOUL ile yanıtlatır, kaydetmeden görülür
- Uzunluk sınırı (~2.000 token) ve uyarı: çekirdek kurallar SOUL'dan bağımsızdır

---

## 4. Ayarlar

| Sekme | İçerik |
|---|---|
| **Asistan** | Asistan adı, SOUL editörü, yanıt uzunluğu tercihi, sesli yanıt açık/kapalı |
| **LLM Sağlayıcıları** | Sağlayıcı ekle: ad, tür (OpenAI-uyumlu / Anthropic-uyumlu), base URL, API key → "Bağlantıyı test et" (`/models` veya küçük istek). Altında **modeller**: model adı, yetenekler (sohbet / görsel / araç kullanımı), bağlam uzunluğu → "Modeli test et" (Türkçe kısa yanıt + süre + hata gösterir) |
| **Model Rolleri** | Ana sohbet modeli · Görsel modeli · Hızlı model (özet, sınıflandırma, hafıza çıkarımı) · Yedek model (hata olursa) |
| **Embedding** | Sağlayıcı (Voyage AI varsayılan, base URL `https://api.voyageai.com/v1`) + API key. Birden fazla model: `voyage-4-large`, `voyage-4`, `voyage-4-lite`, `voyage-code-4`… boyut seçimi (256/512/1024/2048, varsayılan 1024) → "Test et". Bir tanesi **aktif**. Opsiyonel Voyage rerank modeli |
| **Web Arama** | Sağlayıcı (Tavily / Brave), API key, test |
| **Ses** | STT: tarayıcı (varsayılan) veya OpenAI-uyumlu STT modeli; TTS ses seçimi (tr-TR) |
| **Karmed** | Oracle sürümü (varsayılan 11g, EDMX'ten), şema sahibi (HBYS), Tamer'in DB yetkisi (DBA / SELECT_CATALOG_ROLE / yalnız HBYS) → hangi SQL şablonlarının sunulacağını belirler |
| **Bilgi Tabanı** | Doküman listesi, yükle / yeniden indeksle, şema kataloğu durumu ("2.727 tablo, 764 ilişki"), `schema-export` sonucu yükleme |
| **Hafıza** | Arama, arıza kayıtları listesi, düzenle/doğrula, dışa aktar (JSON) |
| **Güvenlik** | Şifre değiştir, açık oturumları kapat, yedek al/geri yükle |

### 4.1 Giriş ve şifre
- Uygulama sunucuda çalışır; Tamer arayüze **yalnızca şifre** girerek ulaşır (kullanıcı adı yok, tek kullanıcı).
- **İlk şifre:** `123456Aa`. Kurulumda seed betiği bu şifrenin argon2 hash'ini `app_settings`'e yazar; düz metin hiçbir yerde saklanmaz. (`.env`'de `INITIAL_PASSWORD` ile değiştirilebilir, verilmezse `123456Aa`.)
- **Şifre değiştirme:** Ayarlar → Güvenlik → mevcut şifre + yeni şifre (iki kez). İstediği zaman, istediği kadar.
- İlk şifre hâlâ kullanılıyorsa üstte kapatılabilir bir uyarı şeridi: *"Varsayılan şifreyi kullanıyorsun, değiştirmeni öneririm."* **Zorunlu değil**, giriş engellenmez.
- Şifre değişince diğer cihazlardaki oturumlar kapanır.
- Oturum: httpOnly + Secure çerez, 30 gün "beni hatırla" (PWA için), hareketsizlikte uzatılır.
- Kaba kuvvet koruması: 5 hatalı denemede artan bekleme süresi (IP bazlı).
- Şifre unutulursa: sunucuda `npm run reset-password` betiği şifreyi tekrar `123456Aa` yapar.

**Embedding modeli değişince:** aktif model değiştirilirse arka planda tüm vektörler yeni modelle yeniden üretilir (ilerleme çubuğu). Eski model vektörleri silinmez, geçiş bitene kadar onlarla arama yapılır.

---

## 5. Katmanlı Hafıza (hiçbir sohbet unutulmaz)

Kural: **Hiçbir kayıt silinmez.** Eskilik yalnızca sıralama ağırlığını düşürür (zaman sönümü), veriyi değil.

```
L0 · ARŞİV        Her mesaj (kullanıcı + asistan + araç çıktısı özeti), embedding'li.
                  Kalıcı. "Geçen yıl ne konuşmuştuk?" sorusunun garantisi.
L1 · ÇALIŞMA      Aktif sohbetin son N mesajı + kayan sohbet özeti.
                  Bağlam dolunca eski kısım özetlenir (özet L2'ye de yazılır).
L2 · EPİZODİK     Her sohbetin özeti + ARIZA KAYITLARI (asıl değerli katman):
                  belirti, modül, hata kodu/mesajı, ilgili tablolar, kök neden,
                  çözüm adımları, kullanılan SQL'ler, sonuç (çözüldü/kısmi/çözülmedi),
                  tarih. Vektör + tam metin + yapısal alanlarla aranır.
L3 · SEMANTİK     Damıtılmış gerçekler: "Bizde Oracle 11g", "C4 -7 = modül lisansı",
                  "Eczane stok kilidi genelde X tablosunda". Güven puanı + kaynak.
L4 · PROSEDÜREL   Doğrulanmış çözüm reçeteleri (runbook): tetikleyici durum + adımlar.
                  Başarılı arıza çözümlerinden aday olarak üretilir, Tamer onaylar.
```

### 5.1 Yazma akışı
1. Her mesaj anında L0'a yazılır; embedding arka planda (kuyruk tablosu, `SKIP LOCKED`) üretilir.
2. Sohbet 20+ mesajı geçince veya kapanınca hızlı model özet çıkarır → L2 sohbet özeti.
3. Sohbet bir arıza çözümüyse hızlı model **arıza kartı taslağı** çıkarır; arayüzde "Arıza kaydı olarak kaydedeyim mi?" kartı belirir. Tamer düzeltip onaylar → L2 `incidents`.
4. Onaylanan arıza "çözüldü" ise → L4 prosedür adayı + L3 gerçekleri (upsert, tekrar görülünce güven artar).
5. Tamer "bu yanlıştı" derse ilgili gerçek/prosedür `invalidated` işaretlenir (silinmez).

### 5.2 Okuma akışı (her soruda)
1. Soru → embedding (Voyage, `input_type=query`).
2. **Önce arıza hafızası**: `incidents` üzerinde hibrit arama (pgvector cosine + `turkish` FTS + hata kodu/modül tam eşleşmesi), RRF ile birleştirme, opsiyonel Voyage rerank.
3. Eşik üstü benzerlik varsa yanıtın başına: *"Tamer, bunu 12 Kasım'da yaşadık (Arıza #42): kök neden …, çözüm …"*
4. Paralel: L3 gerçekler, L4 prosedürler, KB parçaları, şema kataloğu, L0 arşivden en yakın mesajlar.
5. Token bütçesi (ör. 8K): arıza > prosedür > KB > şema > gerçekler > arşiv sırasıyla doldurulur.
6. Zaman sönümü: `skor = benzerlik × (0.7 + 0.3 × e^(-gün/180))` — eski kayıt kaybolmaz, sadece eşit benzerlikte yenisi öne geçer.

### 5.3 Çoklu embedding modeli tasarımı
pgvector HNSW indeksi sabit boyut ister. Çözüm: vektörler tek bir `embeddings` tablosunda, `model_id` ile; her model için kısmi ifade indeksi:
```sql
CREATE INDEX emb_m1_hnsw ON embeddings
  USING hnsw ((vec::vector(1024)) vector_cosine_ops) WHERE model_id = 1;
```
Model eklenince indeks otomatik oluşturulur. Böylece aynı içerik birden fazla modelde vektörlenebilir ve model geçişi kesintisiz olur.

---

## 6. Bilgi tabanı ve Karmed şema kataloğu

### 6.1 Bilgi tabanı (KB)
- Kaynak: `docs/karmed-docs/*/index.htm.txt`, iki rapor, C4 hata kodu tablosu, SQL kütüphanesi, sonradan yüklenen kılavuzlar.
- Başlık bazlı parçalama (~800 token, 100 örtüşme), her parçada `doc`, `modül`, `bölüm` meta verisi.
- C4 hata kodları ayrıca **yapısal tablo** (`c4_error_codes`) → `error_code_lookup` kesin yanıt verir, LLM'e bırakılmaz.
- SQL kütüphanesi (kilit, yavaşlık, tablespace, istatistik, boyut, bekleme) v1.3'teki gibi, **11g sözdizimiyle** ve yetki seviyesine göre (`v$`/`dba_` yoksa `all_` alternatifleri).

### 6.2 Şema kataloğu (EDMX'ten)
İçe aktarma betiği (`scripts/import-edmx.ts`, akışlı XML ayrıştırma — 18 MB):
- `schema_tables`: owner, tablo adı, entity adı, modül (namespace'ten), kolon sayısı
- `schema_columns`: tablo, kolon adı, property adı, tip, uzunluk/precision, nullable, PK mi
- `schema_relations`: 764 ilişki (child tablo/kolon → parent tablo/kolon, çoklu)
- Her tablo için **tablo kartı** metni ("ECZANE modülü · STOK_HAREKET · kolonlar … · ilişkiler …") → embedding → doğal dilden tablo bulma ("hastanın yatış tarihi hangi tabloda?")
- `schema-export.sql` sonucu yüklenirse: trigger, view, index, sequence, `num_rows` bilgileri aynı kataloğa eklenir; fark raporu gösterilir.

### 6.3 SQL üretim koruyucusu
Üretilen her SQL kullanıcıya gösterilmeden önce:
1. Yalnızca `SELECT`/`WITH`; DML/DDL/`GRANT`/`EXECUTE`/çoklu statement → reddedilir, model yeniden üretir.
2. **Şema doğrulama:** SQL'deki tablo ve kolon adları katalogla karşılaştırılır; bilinmeyen ad varsa model düzeltir ya da "bu kolon katalogda yok" uyarısı gösterilir. (Uydurma kolon adını engelleyen ana mekanizma.)
3. Satır sınırı yoksa eklenir (11g: `ROWNUM <= N`).
4. Kart: SQL + açıklama + "ne görmeyi beklersin" + kopyala butonu + "Sonucu yapıştır" alanı.

---

## 7. Doğruluk / halüsinasyon önleme

- **Kaynak zorunluluğu:** Karmed'a dair her iddia [KB], [Şema], [Arıza #], [Hafıza] veya [Web] etiketiyle gelir; etiketler tıklanınca kaynak açılır.
- **Bilmiyorsa:** önce KB + hafıza; yoksa web araması (sonuçlar URL'li); yine yoksa "Bu konuda doğrulanmış bilgim yok" + nasıl öğrenileceği.
- **Yapısal yanıtlar LLM'e bırakılmaz:** C4 hata kodları ve şema bilgisi doğrudan tablodan.
- **SQL şema doğrulaması** (6.3).
- **Düşük sıcaklık** (0.2) teşhis yanıtlarında.
- **Değerlendirme seti:** v1.3'teki 9 kullanıcı hikâyesi + 30 soruluk Türkçe test seti (hata kodları, modül akışları, şema soruları, tekrar eden arıza). Her model/SOUL değişikliğinde çalıştırılabilir.

---

## 8. Çoklu girdi

| Girdi | Akış |
|---|---|
| **Ses** | Mikrofon → Web Speech API `tr-TR` (Chrome/Edge/Android) veya ayarlardaki STT modeli → metin önizleme → gönder. Yanıt opsiyonel `speechSynthesis` ile okunur. Desteklenmeyen tarayıcıda kayıt STT modeline gider. |
| **Görsel** | Kamera/galeri/yapıştır (Ctrl+V ekran görüntüsü) → istemcide ≤2048px'e küçültme → görsel modeline. Karmed hata penceresi, SQL Developer çıktısı, C4 mesajı okunur; hata kodu çıkarılıp araçlara aktarılır. |
| **Belge** | PDF/DOCX/XLSX/CSV/TXT → sunucuda metin → sohbete eklenir; istenirse "Bilgi tabanına ekle". |
| **SQL sonucu** | Metin tablo / CSV / JSON / ekran görüntüsü → otomatik algılama → **PII maskeleme + gönderim önizlemesi** → yorum. |

KVKK: TCKN, ad-soyad, telefon, adres maskelenir; protokol no kısa hash'e çevrilir; ham yapıştırma loglanmaz.

---

## 9. PWA, mobil ve masaüstü

- `app/manifest.ts`: ad "REDGUN", `display: standalone`, tema rengi, 192/512 + maskable ikonlar, kısayollar (Yeni sohbet, Arıza kayıtları).
- Serwist service worker: uygulama kabuğu ve statik dosyalar önbellekte; çevrimdışıyken geçmiş sohbetler okunabilir (IndexedDB önbelleği), yeni mesaj kuyruğa alınıp bağlantı gelince gönderilir.
- Masaüstü kurulumu: Chrome/Edge "Uygulamayı yükle" → Windows'ta ayrı pencere, Başlat menüsü kısayolu. Electron yok.
- Mobil: alt gezinti çubuğu, tek el kullanımı, büyük mikrofon butonu, iOS Safari güvenli alan desteği.
- **HTTPS zorunlu** (kurulum ve mikrofon için): Caddy + Let's Encrypt, sertifika otomatik alınır ve yenilenir.

### 9.1 Yayın adresi
- Uygulama **internete açık** çalışır. Geçici adres: **`https://tamerhan.erkanerdem.online`**
- Alan adı koda gömülmez: `.env` içindeki `APP_DOMAIN` değişkeninden okunur (Caddyfile, manifest `start_url`/`scope`, çerez ayarları). Adres değişince yalnızca `APP_DOMAIN` güncellenir, DNS A kaydı yeni adrese yönlendirilir ve `docker compose up -d` çalıştırılır; Caddy yeni sertifikayı kendisi alır.
- Adres değişince PWA'nın telefona/masaüstüne yeniden kurulması gerekir (tarayıcılar kurulu uygulamayı origin'e bağlar); hafıza ve ayarlar sunucuda olduğu için hiçbir veri kaybolmaz.
- Sunucuda yalnızca 80/443 portları açık; Postgres dışarıya kapalı (yalnızca Docker iç ağı).

---

## 10. Veri modeli (özet)

```
app_settings          (tek satır: asistan_adi, oracle_surum, db_yetki, tercihler)
soul_versions         (id, icerik, aktif, created_at)
llm_providers         (id, ad, tur, base_url, api_key_enc, aktif)
llm_models            (id, provider_id, model_adi, yetenekler[], baglam, son_test, son_test_sonuc)
model_roles           (rol: chat|vision|fast|fallback → model_id)
embedding_providers   (id, ad, base_url, api_key_enc)
embedding_models      (id, provider_id, model_adi, boyut, aktif, rerank_mi)
search_providers      (id, tur, api_key_enc, aktif)

conversations         (id, baslik, ozet, created_at, updated_at)
messages              (id, conversation_id, rol, icerik, ekler jsonb, kaynaklar jsonb, tsv, created_at)   -- L0
conversation_summaries(id, conversation_id, ozet, aralik)                                                  -- L1→L2
incidents             (id, conversation_id, baslik, belirti, modul, hata_kodu, tablolar[], kok_neden,
                       cozum, sqller jsonb, sonuc, dogrulandi, tsv, created_at)                            -- L2
facts                 (id, konu, icerik, guven, kaynak, gorulme, gecersiz, ...)                            -- L3
procedures            (id, baslik, tetikleyici, adimlar jsonb, dogrulandi, kullanim, ...)                  -- L4

kb_documents / kb_chunks
schema_tables / schema_columns / schema_relations / schema_extras (trigger, view, index, sequence)
c4_error_codes
uploads
embeddings            (id, kaynak_tur, kaynak_id, model_id, vec vector)   + model başına kısmi HNSW
embedding_jobs        (kuyruk)
```

---

## 11. Klasör yapısı

```
redgun/
├── app/
│   ├── (auth)/giris/page.tsx
│   ├── (app)/sohbet/[id]/page.tsx
│   ├── (app)/arizalar/page.tsx
│   ├── (app)/bilgi-tabani/page.tsx
│   ├── (app)/ayarlar/{asistan,llm,embedding,arama,ses,karmed,hafiza,guvenlik}/page.tsx
│   ├── api/{chat,upload,stt,embed-jobs,providers/test,models/test}/route.ts
│   ├── manifest.ts
│   └── sw.ts
├── components/{chat,settings,incidents,pwa}/
├── lib/
│   ├── ai/{registry.ts,prompt.ts,tools/*.ts}
│   ├── memory/{write.ts,recall.ts,summarize.ts,extract.ts}
│   ├── kb/{ingest.ts,search.ts}
│   ├── karmed/{schema.ts,sql-guard.ts,sql-library.ts,c4-codes.ts,result-parse.ts}
│   ├── embed/voyage.ts
│   ├── security/{crypto.ts,pii.ts,session.ts}
│   └── db/{schema.ts,client.ts}
├── scripts/{import-edmx.ts,ingest-docs.ts,seed.ts,backup.ts}
├── soul/default-soul.md
├── docs/                     (mevcut Karmed belgeleri)
├── drizzle/                  (migration'lar)
├── docker-compose.yml
└── .env.example              (APP_DOMAIN, DATABASE_URL, APP_SECRET, ENCRYPTION_KEY, INITIAL_PASSWORD)
```

---

## 12. Fazlar

| Faz | İçerik | Süre |
|---|---|---|
| **0 · İskelet** | Next.js 16.5 + Tailwind + shadcn, Docker Compose (Postgres+pgvector+Caddy), Drizzle şeması, şifreli giriş (ilk şifre `123456Aa`), şifre değiştirme, PWA manifest + ikonlar | 1–2 gün |
| **1 · Ayarlar + Provider** | Provider/model CRUD, şifreli key, bağlantı ve model test butonları, model rolleri, Voyage embedding modelleri + test, web arama provider | 2–3 gün |
| **2 · Sohbet + SOUL** | Streaming sohbet, sohbet listesi, asistan adı, SOUL editörü + sürümleri + "Dene", çekirdek kurallar, kaynak etiketleri | 2–3 gün |
| **3 · Bilgi tabanı + şema** | `import-edmx.ts`, tablo kartları + embedding, `ingest-docs.ts`, C4 kod tablosu, SQL kütüphanesi (11g), `kb_search`/`schema_lookup`/`error_code_lookup` araçları, Bilgi Tabanı sayfası | 3–4 gün |
| **4 · Katmanlı hafıza** | L0 yazma + embedding kuyruğu, özetleme, arıza kartı taslağı/onayı, gerçek/prosedür çıkarımı, hibrit geri çağırma + RRF + rerank, Arıza Kayıtları sayfası | 4–5 gün |
| **5 · SQL teşhis döngüsü** | `generate_sql` + SQL koruyucu + şema doğrulama, SQL kartı, sonuç yapıştırma + PII maskeleme + önizleme, `analyze_result` | 3–4 gün |
| **6 · Çoklu girdi** | Ses (Web Speech + STT provider + TTS), görsel (kamera/yapıştır/küçültme), belge ayrıştırma | 2–3 gün |
| **7 · Web arama + PWA son** | `web_search` aracı, service worker + çevrimdışı okuma + mesaj kuyruğu, mobil cilalama, masaüstü kurulum testi | 2 gün |
| **8 · Sertleştirme + teslim** | SQL koruyucu ve PII testleri, 30 soruluk değerlendirme seti, yedekleme betiği, kurulum talimatı (README içinde) | 2–3 gün |

**Toplam:** ~21–29 iş günü (tek geliştirici). Faz 3 ve Faz 1 birbirinden bağımsız → paralel yürütülebilir.

**Uygulama yürütmesi (Erkan'ın tercihi):** fazlar alt görevlere bölünüp alt ajanlarla yürütülür — karmaşık işler (hafıza geri çağırma, SQL koruyucu, EDMX içe aktarma) Opus; normal işler (ayarlar, sohbet UI, PWA) Sonnet; hafif işler (ikonlar, seed, metinler) Haiku.

---

## 13. Riskler

| Risk | Önlem |
|---|---|
| Uydurma tablo/kolon adı | Şema doğrulaması + katalog dışı ad uyarısı |
| Üretilen SQL'in canlıda yük oluşturması | Satır sınırı, ağır sorgularda "önce test ortamında dene" uyarısı |
| Hasta verisi sızıntısı (KVKK) | PII maskeleme + gönderim önizlemesi, ham veri loglanmaz |
| Mobil/PWA için HTTPS | Caddy + iç CA veya alan adı; kurulumda netleştirilecek |
| Uygulamanın internete açık olması | Şifre + Secure/httpOnly çerez, hatalı deneme sınırı, varsayılan şifre uyarısı, güvenlik başlıkları (HSTS, CSP), `robots: noindex`, Postgres dışa kapalı, tüm API rotalarında oturum kontrolü, Next.js güvenlik yamalarının takibi |
| Embedding modeli değişimi | Arka planda yeniden vektörleme, eski vektörler korunur |
| Seçilen modelin görsel/araç desteği olmaması | Model yetenek bayrakları + rol bazlı yönlendirme + yedek model |
| SOUL'un çekirdek kuralları bozması | Çekirdek kurallar ayrı ve önce gelir; SOUL ile ezilemez |
| Hafıza büyümesi | Silme yok; HNSW + kısmi indeks, arşiv aramasında tarih filtresi |

---

## 14. Açık sorular (Tamer / Erkan)

1. ~~Nerede çalışacak?~~ → **Sunucuda, internete açık**, geçici adres `tamerhan.erkanerdem.online` (değişebilir, `APP_DOMAIN` ile), Tamer şifreyle bağlanır (7 Aralık 2026).
2. **Oracle sürümü:** EDMX 11.2 diyor; canlı sistem hâlâ 11g mi, yükseltildi mi?
3. **Tamer'in DB yetkisi:** DBA / SELECT_CATALOG_ROLE / yalnız HBYS?
4. **Eksik kılavuzlar:** Hasta Kayıt, Pol-Ser, Yatan Hasta, Faturalama, LBYS dokümanları temin edilebilir mi?
5. **Web arama sağlayıcısı:** Tavily mi Brave mi (ikisi de API key ister)?
6. **Varsayılan asistan adı:** Kurulumda ne yazılsın? (Tamer sonra değiştirebilir.)
