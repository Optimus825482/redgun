# KARMED ASİSTAN — Proje Dokümanı

**Sürüm:** 1.3
**Tarih:** 6 Aralık 2026
**Sahibi:** Erkan
**Kullanıcı:** Hastane Bilgi İşlem biriminde çalışan tek kullanıcı (arkadaş)
**Amaç:** Karmed HBYS hakkında her şeyi bilen, veritabanı sorunlarında teşhis eden, katmanlı hafızalı, sesli/görsel/belge destekli kişisel asistan

> **v1.1:** DB motoru **Oracle**, asistan internete çıkabiliyor (bulut LLM).
> **v1.2:** Canlı DB'ye **read-only kullanıcı açılamıyor** → mimari **bağlantısız (disconnected) teşhis** modeline geçti.
> **v1.3:** **Şema export'u alınabiliyor (onaylandı)** → [`sql/schema-export.sql`](sql/schema-export.sql) yazıldı. Projenin en kritik bağımlılığı çözüldü; asistan artık gerçek tablo/kolon/FK adlarıyla SQL yazabilir.

---

## 0. Yönetici Özeti

Bu proje, bir hastane bilgi işlem uzmanının Karmed HBYS ile ilgili günlük sorunlarını çözmek için tasarlanmış **tek kullanıcılı, yerel çalışan bir AI asistanıdır**. Üç temel eksende değer üretir:

1. **Bilgi ekseni:** Karmed'ın modül yapısı, iş akışları, hata kodları, C4 Server mantığı — dokümanlardan ve deneyimden öğrenilmiş bilgi tabanı.2. **Teşhis ekseni:** Oracle kilitlenme, yavaşlık, tablespace, istatistik sorunlarında **çalıştırılabilir SQL üretir**; kullanıcı sonucu yapıştırınca kök nedeni yorumlar.
3. **Hafıza ekseni:** Her çözülen sorun kalıcı hafızaya yazılır; aynı sorun tekrar sorulduğunda asistan hatırlar.

**Kritik tasarım kararları (araştırma sonucu):**

| Karar | Gerekçe |
|---|---|
| **Canlı veritabanı bağlantısı YOK — SQL üret, kullanıcı çalıştırsın** | Read-only kullanıcı açılamıyor; ayrıca canlı sisteme dokunmama garantisi |
| **Sesli sohbet için harici STT/TTS** | CommandCode API ses/audio **desteklemiyor** (şema reddediyor) |
| **Belge yükleme client-side metin çıkarımı** ile | CommandCode dosya parçası (file part) kabul etmiyor, yalnızca metin + görsel |
| **Yerel embedding** | CommandCode'da embedding endpoint'i yok |
| Hasta verisi **maskelenir**, LLM'e ham veri gitmez | KVKK — kişisel sağlık verisi |
| **Şema kullanıcı export'undan öğrenilir** | Şema halka açık değil, canlı keşif imkânsız |

---

## 1. Araştırma Bulguları (Temel Dayanaklar)

### 1.1 CommandCode Provider API — doğrulanmış yetenekler

Canlı `/models` çağrısıyla teyit edildi (5 Aralık 2026): **112 model** erişilebilir.

| Özellik | Durum | Detay |
|---|---|---|
| Base URL | ✅ | `https://api.commandcode.ai/provider/v1` |
| Kimlik doğrulama | ✅ | `Authorization: Bearer <CMD_API_KEY>` (Anthropic uyumluysa `x-api-key`) |
| Chat Completions | ✅ | `POST /chat/completions` — OpenAI şeması |
| Responses API | ✅ | `POST /responses` — OpenAI Responses şeması |
| Anthropic Messages | ✅ | `POST /messages` — Claude modelleri **yalnızca** burada |
| Streaming | ✅ | `stream: true`, son chunk'ta `usage` |
| **Görsel (vision)** | ✅ | Metin + image part kabul edilir |
| **Ses / audio** | ❌ | **Şema reddediyor** |
| **Dosya / doküman part** | ❌ | **Şema reddediyor** |
| Function/tool calling | ✅ | `function` ve `custom` istemci tarafında çalışır |
| Uzak MCP araçları | ❌ | `type: "mcp"` reddedilir → MCP'yi kendin çalıştır, `function` olarak tanımla |
| ZDR (sıfır veri saklama) | ✅ | `x-cmd-zdr: 1` başlığı |
| İstek gövdesi limiti | 32 MiB | Aşımda `413` |
| Fiyatlandırma | Kredi | "No markup", kredi süresi dolmaz |

**Model endpoint dağılımı:**

| Grup | Adet | Endpoint |
|---|---|---|
| Claude modelleri | 12 | yalnız `/messages` |
| GPT / DeepSeek / Kimi / GLM | 80 | `/chat/completions` + `/responses` |
| Karma | 20 | değişken |

**Önerilen model eşlemesi (proje için):**

| Görev | Model | Gerekçe |
|---|---|---|
| Ana sohbet + teşhis | `claude-sonnet-5` (1M ctx) | Güçlü akıl yürütme, araç kullanımı |
| Görsel analiz (ekran görüntüsü) | `claude-sonnet-5` veya `gpt-6.2-astra` | Vision + yüksek bağlam |
| Hızlı/ucuz işler (özet, sınıflandırma) | `deepseek/deepseek-v4.1-flash-fast` | Maliyet |
| Uzun belge analizi (50+ sayfa) | `claude-sonnet-5-5` (1M ctx) | Bağlam penceresi |

> ⚠️ Claude modelleri `/messages` (Anthropic şeması) ister. Diğerleri `/chat/completions`. **Yanlış endpoint 400 döner.** Bu yüzden adaptör katmanı şart (§5.3).

### 1.2 Karmed veritabanı katmanı — bulunan gerçekler

Halka açık kaynaklarda **şema yok** (beklenen: ticari kapalı sistem). Ancak C4 Server dokümanından somut teknik gerçekler çıktı:

**Veritabanı motorları:**
- **Oracle** — ✅ **Bu kurulumda kullanılan motor.** Nesne sahibi kullanıcı `hbys`, şema `sistem`. Kanıt: `grant insert on sistem.yil to hbys;`
- **Firebird / InterBase** — diğer Karmed kurulumlarında kullanılabiliyor (`.GDB`). **Bu projede kapsam dışı**; yalnızca kurum ileride geçiş yaparsa diye not olarak tutuluyor.

**Yılbaşı devri (kritik işletim bilgisi):**

Firebird kurulumlarında dosya her yıl yeniden adlandırılır:
```
HBYS2025.GDB  →  HBYS2026.GDB
```

**Oracle kurulumunda (bu proje):** Veritabanı dosyası yeniden adlandırılmaz; yıl devri C4 Server'ın "Yılbaşı işlemleri" butonuyla yapılır. Buton, `sistem.yil` tablosuna yeni yıl satırı ekler ve sayaçları sıfırlar. Oracle'da ön koşul:

```sql
-- Gerekirse (C4 -14 / hata alınırsa) hbys kullanıcısına yetki
GRANT INSERT ON sistem.yil TO hbys;
```

- İşlem **31 Aralık 23:50'de** yapılır
- Öncesinde C4 Server **duraklatılır**
- Veritabanı **RMAN veya Data Pump ile yedeklenir** (`expdp hbys/... DIRECTORY=dpump_dir DUMPFILE=yilsonu_2025.dmp`)
- 00:00'da sistem yeniden başlatılır
- Sonrasında protokol / defter / icmal / vezne numaralarının 1'den başladığı **doğrulanır**
- C4'ün ürettiği log dosyası desteğe gönderilir

> 🔴 **Bu, asistanın bilmesi gereken en önemli operasyonel bilgi.** "Yılbaşı devri yaparken hata aldım" sorusunun cevabı burada.

**Firebird teknik parametreleri — yalnızca referans (bu projede kullanılmıyor):**
| Parametre | Değer |
|---|---|
| Türkçe karakter seti | `WIN1254` |
| Yönetici kullanıcı | `SYSDBA` |
| Sağlık kontrolü | `gstat -h db.gdb > db_stat.txt` |
| Bakım | `gfix -sweep`, `gfix -h <interval>` |
| Yedek | `gbak -b`, geri yükleme `gbak -c` |
| Uzun sorgu izleme | `MON$STATEMENTS` |

**Oracle teknik parametreleri (bu proje):**
| Parametre | Değer |
|---|---|
| Şema sahibi | `HBYS` |
| Sistem şeması | `SISTEM` |
| Asistanın erişimi | ❌ **Yok** — bağlantı kurulmuyor (v1.2) |
| Kullanıcının aracı | SQL Developer / PL-SQL Developer / DBMS arayüzü |
| Karakter seti | `AL32UTF8` (Türkçe için doğru) / eski kurulumda `WE8ISO8859P9` |
| Yedek | RMAN / Data Pump (`expdp`) — kullanıcı kendi yetkisiyle |
| İstatistik | `DBMS_STATS.GATHER_SCHEMA_STATS('HBYS')` |
| Uzun sorgu izleme | `v$session`, `v$sql`, `v$sql_monitor` (11g+) — şablon olarak |
| Plan analizi | `DBMS_XPLAN.DISPLAY_CURSOR` — şablon olarak |

**C4 Server hata kodları — asistanın ezberlemesi gereken tablo:**

| Kod | Anlamı | İlk müdahale |
|---|---|---|
| -101 | Harici hata | `C:\C_4` klasörü + yazma izni + C4 güncelle |
| -100 | C4'e bağlanılamadı | Ağ + C4 servisi çalışıyor mu |
| -99 | Modül kodu girilmemiş | Modül programcısına ilet |
| -98 | Hash doğrulanamadı | EXE güncelle |
| -17 | Dosya boyutu geçersiz | `VerTakip.xml` kontrol / makine bilgilerini yeniden gir |
| -16 | Checksum uyumsuz | Modül + C4 güncelle |
| -15 | C4 sürüm uyumsuz | C4 güncelle |
| -14 | XML hash uyumsuz | Kurum adındaki Türkçe karakteri kaldır |
| -13 | Dosya indirme başarısız | İnternet + versiyon takip sistemi |
| -12 / -11 | Dosya tarihi eski / uymuyor | Versiyon güncelleme |
| -10 | XML bilgi uyuşmazlığı | Versiyon güncelleme |
| -9 | XML yüklenemedi | İnternet + `C:\C_4` yazma izni |
| -8 | XML geçersiz | C4 güncelle |
| -7 | Tanımlanmamış modül kodu | **Kurumun modül lisansını araştır** |
| -6 | Bilinmeyen modül kodu | Programcıya ilet |
| -5 / -4 | Sürüm üst/alt limit dışı | Versiyon takip sistemi |
| -3 | Sunucu/terminal saati uyumsuz | **Saatleri eşitle** |
| -2 | Sürüm numarası girilmemiş | Programcıya ilet |

### 1.3 Mevcut doküman envanteri (asistanın bilgi tabanına girecek)

`http://depo.kardelenyazilim.com/destek/yardim/`

| Klasör | Doküman | Tarih | Kapsam |
|---|---|---|---|
| 1000 | C4 Server | ~2014 | Yılbaşı devri + 18 hata kodu |
| 1400 | Ameliyathane Modülü | 01.07.2012 | F1–F11 kısayolları, randevu, steril paket, ilaç sarf |
| 2000 | LBYS + SSS | 01.07.2012 | Barkod renkleri, sonuç onay zinciri, cihaz entegrasyonu |
| 3000 | Eczane Modülü | — | SUT kodu, stok, servis istemi, MKYS, imha |
| 3100 | TMYS | 2017 | Taşınır/demirbaş, muayene raporu, MKYS, yılsonu |
| 7100 | Bordro | — | Özlük, hakediş, ek ödeme, HAKUKS |
| 7200 | İKYS + PDKS | — | Personel kartı, izin, vardiya, PDKS |

**Modül envanteri (24 başlık):** Hasta Kayıt, Pol-Ser, Yatan Hasta, LBYS, RBYS, Patoloji, Eczane, Ameliyathane, Ameliyat Süreç Takip, Yoğun Bakım (SivitCare), Diş, Sterilizasyon, Kan Bankası, KDS, Olay Afet Kaydı, Faturalama, TMYS, Bordro, İKYS/PDKS, İstatistik, Web Yönetici, KYS, Uzaktan Eğitim, KarAHBS.

**Entegrasyonlar:** MHRS, e-Nabız, MEDULA, SUT, MKYS, PACS.

**Eksik (doldurulacak):** Hasta Kayıt, Pol-Ser, Yatan Hasta, Faturalama kılavuzları — kurumdan temin edilecek.

---

## 2. Kapsam ve Kapsam Dışı

### ✅ Kapsam içi
- Karmed modül iş akışları ve ekran mantığı soruları
- C4 Server hata kodu teşhisi
- Veritabanı sorgu yazma, yavaşlık/kilit analizi, salt-okunur teşhis
- Yılbaşı devri, yedekleme, sweep gibi bakım işlemleri rehberliği
- Ekran görüntüsünden hata okuma
- Belge (PDF/DOCX/XLSX) analizi
- Sesli soru sorma
- Geçmiş çözümleri hatırlama

### ❌ Kapsam dışı (bilinçli)
- **Canlı veritabanına doğrudan bağlantı** — read-only kullanıcı açılamıyor (v1.2 kararı)
- Canlı veritabanında **yazma işlemi** (UPDATE/DELETE/DDL) — hiçbir koşulda
- Hasta verisinin LLM'e gönderilmesi
- Çok kullanıcılı yetkilendirme / rol yönetimi
- Mobil uygulama (v2'de PWA yolu açık)
- Karmed'ın kendi yerine geçme — asistan **danışman**, otomasyon değil

---

## 3. Kullanıcı Hikâyeleri

| # | Hikâye | Kabul kriteri |
|---|---|---|
| H1 | "C4 -7 hatası alıyorum" diye sorar | Asistan hata kodunu tanır, lisans + modül kodu adımlarını verir |
| H2 | "Eczane stok çıkışı yapamıyoruz" diye sorar | Menü yolunu (Ürün Giriş İşlemleri → ...) adım adım verir |
| H3 | "Sistem 14:00'te kilitlendi" der | **Çalıştırılabilir kilit sorgusu üretir**, sonucu yapıştırınca yorumlar |
| H4 | Hata ekran görüntüsü yükler | Görselden hata kodunu okur, çözüm verir |
| H5 | 60 sayfalık PDF yükler | Belgeyi özetler, Karmed bilgisiyle ilişkilendirir |
| H6 | Sesli soru sorar | Transkript edilir, cevap sesli döner |
| H7 | Aynı sorunu 2 hafta sonra tekrar sorar | Hafızadan önceki çözümü hatırlar, "geçen sefer şu çözüldü" der |
| H8 | "Hasta tablosunda şu alanı nasıl bulurum" der | Şema bilgisinden SQL yazar, kopyala-yapıştır hazır verir |
| H9 | SQL Developer'dan sonuç tablosu yapıştırır | Sonucu okur, anomaliyi/kök nedeni yorumlar |

---

## 4. Sistem Mimarisi

### 4.0 Temel tasarım: bağlantısız (disconnected) teşhis

**Canlı DB'ye erişim yok.** Bu yüzden asistan bir **"sorgu üretici + sonuç yorumlayıcı"** olarak çalışır:

```
Asistan SQL üretir → kullanıcı kopyalar → kendi SQL Developer/PLSQL
Developer'ında çalıştırır → sonucu asistana yapıştırır → asistan yorumlar
```

Bu bir kısıt değil, **üç açıdan avantaj**:

| Avantaj | Açıklama |
|---|---|
| Sıfır risk | Asistan canlı sisteme asla dokunamaz — yanlış UPDATE ihtimali yapısal olarak imkânsız |
| Kurulum kolaylığı | DB kimlik bilgisi, ağ erişimi, firewall izni, grant görüşmesi yok |
| KVKK temiz | Veri asistanın eline geçmez; yalnızca kullanıcının **bilerek yapıştırdığı** kadarı gider |

Bedeli: her teşhis adımı **manuel** — otomatik döngü yok. Ama kullanıcı zaten Bilgi İşlem'de çalışıyor ve SQL Developer açık.

```
┌─────────────────────────────────────────────────────────────────┐
│  KULLANICI (tarayıcı, 127.0.0.1)                                 │
│  ┌───────────────┐  ┌──────────────┐  ┌───────────────────────┐ │
│  │ Mikrofon      │  │ Dosya/Görsel │  │ Metin + SQL sonucu    │ │
│  │ Web Speech API│  │ drag&drop    │  │ yapıştırma            │ │
│  └───────┬───────┘  └──────┬───────┘  └───────────┬───────────┘ │
└──────────┼─────────────────┼──────────────────────┼─────────────┘
           │ STT (tarayıcı)  │ metin çıkarımı       │
           ▼                 ▼                      ▼
┌─────────────────────────────────────────────────────────────────┐
│  NEXT.JS 15 (App Router) — TEK UYGULAMA                          │
│                                                                  │
│  ┌────────────────────────────────────────────────────────────┐ │
│  │ ORKESTRASYON KATMANI                                       │ │
│  │  • Router: soru tipini sınıfla (bilgi / SQL / yorum / belge)│ │
│  │  • Context Builder: hafıza + bilgi tabanı + ŞEMA ÖNBELLEĞİ  │ │
│  │  • Tool Executor: SQL üretimi, doküman arama, hata lookup   │ │
│  │  • Guardrails: SQL güvenlik denetimi + PII maskeleme        │ │
│  └────────────────────────────────────────────────────────────┘ │
│                                                                  │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────────────────┐ │
│  │ HAFIZA       │ │ BİLGİ TABANI │ │ ŞEMA ÖNBELLEĞİ           │ │
│  │ 4 katman     │ │ RAG (FTS5)   │ │ schema_cache (SQLite)    │ │
│  │ SQLite       │ │ SQLite FTS5  │ │ Kullanıcının import ettiği│ │
│  └──────────────┘ └──────────────┘ └──────────────────────────┘ │
│                                                                  │
│  ┌────────────────────────────────────────────────────────────┐ │
│  │ ❌ DB KONEKTÖRÜ YOK — canlı bağlantı kurulmuyor            │ │
│  └────────────────────────────────────────────────────────────┘ │
└──────────────────────────┬──────────────────────────────────────┘
                           │ HTTPS
                           ▼
┌─────────────────────────────────────────────────────────────────┐
│  COMMANDCODE PROVIDER API                                        │
│  /chat/completions  ·  /messages  ·  /responses                 │
│  Model: claude-sonnet-5 / gpt-6.2-astra / deepseek-flash        │
│  Tool calling ✅ · Vision ✅ · Audio ❌ · File ❌                │
└─────────────────────────────────────────────────────────────────┘
```

### 4.1 Neden tek Next.js (Python değil)?

- CommandCode API OpenAI-uyumlu, TS SDK'lar olgun
- Streaming SSE, tek dil, tek deploy
- **Oracle sürücüsü gerekmiyor** → daha az bağımlılık, daha kolay kurulum
- Sonradan Python servisi eklemek mümkün (özellikle gelişmiş ML için)

---

## 5. Teknoloji Yığını

| Katman | Seçim | Sürüm | Neden |
|---|---|---|---|
| Framework | Next.js App Router | 15.x | RSC + streaming + tek repo |
| Dil | TypeScript | 5.x | Tip güvenliği, araç çağrısı şemaları |
| UI | Tailwind + shadcn/ui | — | Hızlı, erişilebilir |
| LLM istemcisi | `openai` + `@anthropic-ai/sdk` | güncel | İki şema da gerekli |
| **Deploy** | **Yerel makine (`npm run dev` / `next start`)** | — | İnternet var → bulut LLM; karmaşık sunucu kurulumu yok |
| Ana DB (hafıza) | SQLite (`better-sqlite3`) | — | Sıfır kurulum, tek kullanıcı |
| Arama | SQLite FTS5 | — | Doküman + hafıza araması, ayrı servis yok |
| Embedding | `@xenova/transformers` (yerel, `multilingual-e5-small`) | — | CommandCode'da embedding yok, KVKK için yerel |
| ~~Oracle sürücüsü~~ | ~~`oracledb`~~ | — | ❌ **Kaldırıldı** — canlı DB bağlantısı yok |
| Belge ayrıştırma | `pdf-parse`, `mammoth`, `xlsx`, `tesseract.js` | — | PDF/DOCX/XLSX/OCR + **SQL sonucu yapıştırma** |
| Ses (STT) | Web Speech API (tarayıcı) + `whisper.cpp` yedek | — | **CommandCode ses desteklemiyor** |
| Ses (TTS) | `SpeechSynthesis` (tarayıcı) | — | Ücretsiz, yerel |
| Doğrulama | Zod | — | Tool parametre şeması |

> **Ses kararı gerekçesi:** CommandCode şeması `audio` part'ı reddediyor. Bu yüzden ses **hiçbir zaman API'ye gitmez** — tarayıcıda metne çevrilir, metin gönderilir; cevap tarayıcıda seslendirilir. Bu hem ücretsiz hem KVKK açısından en temiz yol.

> **v1.2 avantajı:** `oracledb` bağımlılığı ve tüm bağlantı yönetimi düştüğü için kurulum ciddi şekilde basitleşti. Artık sadece Node + SQLite yeterli.

---

## 6. Katmanlı Hafıza Mimarisi

Dört katman + iki yardımcı mekanizma. Hepsi SQLite'ta, tek dosya (`data/karmed.db`).

### 6.1 Katmanlar

```
┌──────────────────────────────────────────────────────────────┐
│ L1 · ÇALIŞMA HAFIZASI (Working)                              │
│ Süre: oturum boyunca · Yer: RAM + son N mesaj                │
│ İçerik: aktif konuşma, yüklenen belgelerin özeti, açık dosya │
│ Yönetim: 20 mesajı aşınca özetle → L3'e yaz                  │
└──────────────────────────────────────────────────────────────┘
                              ▼
┌──────────────────────────────────────────────────────────────┐
│ L2 · EPİZODİK (Episodic) — "ne oldu"                         │
│ Süre: kalıcı · Tablo: episodes                               │
│ İçerik: her oturumun özeti, sorulan soru, verilen çözüm,     │
│         sonuç (çözüldü/çözülmedi), modül, hata kodu          │
│ Erişim: tarih + modül + benzerlik                            │
└──────────────────────────────────────────────────────────────┘
                              ▼
┌──────────────────────────────────────────────────────────────┐
│ L3 · SEMANTİK (Semantic) — "ne biliyoruz"                    │
│ Süre: kalıcı · Tablo: facts                                  │
│ İçerik: damıtılmış, normalleştirilmiş gerçekler              │
│  ör. "Karmed'da yılbaşı devri 31 Aralık 23:50'de yapılır"    │
│  ör. "C4 -7 hatası = modül lisansı yok"                      │
│ Bakım: tekrar eden kayıt birleştirilir, çürüyen silinir      │
└──────────────────────────────────────────────────────────────┘
                              ▼
┌──────────────────────────────────────────────────────────────┐
│ L4 · PROSEDÜREL (Procedural) — "nasıl yapılır"               │
│ Süre: kalıcı · Tablo: procedures                             │
│ İçerik: adım adım çözüm reçeteleri (runbook)                 │
│  ör. "Kilit analizi: 1) MON$STATEMENTS bak 2) ... 3) ..."    │
│ Kaynak: dokümanlar + başarılı çözümlerden otomatik çıkarım   │
└──────────────────────────────────────────────────────────────┘
```

### 6.2 Yardımcı mekanizmalar

**A. Bilgi Tabanı (RAG) — hafızadan ayrı**
- Karmed dokümanları parçalanır (`chunk ~800 token, overlap 120`)
- SQLite FTS5 ile BM25 araması + yerel embedding ile vektör araması → **hibrit skor**
- Kaynak her zaman cevapta gösterilir (`[KB: eczane.md §4.2]`)

**B. Profil (User Profile)**
- Tek satırlık kalıcı kullanıcı modeli: hangi modülde çalışıyor, Oracle sürümü, hastane adı, tercih ettiği cevap dili/uzunluğu
- Her oturum başında context'e enjekte edilir (~200 token)

### 6.3 Şema

```sql
-- Profil
CREATE TABLE profile (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  hospital TEXT,           -- hastane adı (opsiyonel)
  db_engine TEXT DEFAULT 'oracle',
  db_version TEXT,          -- ör. '19c'
  modules TEXT,            -- JSON dizi: aktif modüller
  verbosity TEXT DEFAULT 'normal',
  updated_at TEXT
);

-- L2 Epizodik
CREATE TABLE episodes (
  id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  module TEXT,                 -- 'LBYS','Eczane',...
  error_code TEXT,             -- '-7','-100',...
  question TEXT NOT NULL,
  resolution TEXT,             -- çözüm özeti
  outcome TEXT,                -- 'solved'|'unsolved'|'partial'
  summary TEXT                 -- oturum özeti (LLM üretimi)
);
CREATE INDEX idx_ep_module ON episodes(module);
CREATE INDEX idx_ep_error  ON episodes(error_code);

-- L3 Semantik
CREATE TABLE facts (
  id INTEGER PRIMARY KEY,
  subject TEXT NOT NULL,       -- 'C4 -7'
  predicate TEXT NOT NULL,     -- 'anlami'
  object TEXT NOT NULL,        -- 'modul lisansi tanimli degil'
  confidence REAL DEFAULT 0.8,
  source TEXT,                 -- 'doc:1000' | 'episode:42' | 'user'
  hits INTEGER DEFAULT 0,      -- kaç kez doğrulandı
  created_at TEXT, updated_at TEXT,
  UNIQUE(subject, predicate, object)
);

-- L4 Prosedürel
CREATE TABLE procedures (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  module TEXT,
  trigger TEXT,                -- hangi durumda kullanılır
  steps TEXT NOT NULL,         -- JSON: [{n, action, sql?, expect?}]
  verified INTEGER DEFAULT 0,  -- gerçekten işe yaradı mı
  uses INTEGER DEFAULT 0
);

-- Bilgi tabanı
CREATE TABLE kb_chunks (
  id INTEGER PRIMARY KEY,
  doc_id TEXT, source_path TEXT, section TEXT,
  content TEXT NOT NULL,
  embedding BLOB
);
CREATE VIRTUAL TABLE kb_fts USING fts5(content, section, tokenize='unicode61 remove_diacritics 2');

CREATE TABLE kb_docs (
  id TEXT PRIMARY KEY, title TEXT, module TEXT,
  version TEXT, source_path TEXT, sha256 TEXT,
  ingested_at TEXT
);

-- Belgeler (kullanıcının yüklediği)
CREATE TABLE uploads (
  id INTEGER PRIMARY KEY, filename TEXT, mime TEXT,
  extracted_text TEXT, summary TEXT, created_at TEXT
);
```

### 6.4 Hafıza yazma/okuma kuralları

**Yazma (write path):**
1. Oturum biter → LLM oturumu özetler → `episodes`'a bir satır
2. Özetten **çıkarılabilir gerçekler** ayrıştırılır → `facts` (upsert, çakışmada `confidence` artır)
3. Başarılı çözüm adım dizisi ise → `procedures` (aday olarak, `verified=0`)
4. Kullanıcı "bu doğru" derse → `procedures.verified=1`, `facts.hits+1`

**Okuma (read path) — her soruda:**
1. Profil enjekte et (200 token)
2. Son 3 epizodun özeti (600 token)
3. Soruyla ilgili `facts` (FTS5, top 8)
4. İlgili `procedures` (top 3)
5. KB hibrit arama (top 6 chunk)
6. **Toplam bütçe ≤ 6000 token** — aşılırsa en düşük skorlu kesilir

**Çürüme (decay):** 90 gündür kullanılmayan ve `hits=0` olan `facts` silinir. `verified=0` prosedürler 30 gün sonra arşivlenir.

---

## 7. Veritabanı Teşhis Katmanı (Bağlantısız Model)

### 7.1 Temel akış

Canlı bağlantı yok. Asistan **SQL üretir**, kullanıcı kendi aracında çalıştırır, sonucu geri getirir.

```
┌──────────────────────────────────────────────────────────────┐
│ 1. SORU                                                      │
│    "Sistem 14:00'te kilitlendi, ne yapmalıyım?"              │
└──────────────────────────┬───────────────────────────────────┘
                           ▼
┌──────────────────────────────────────────────────────────────┐
│ 2. ASİSTAN SQL ÜRETİR                                        │
│    • Şema önbelleğinden tablo/kolon adlarını doğrular        │
│    • Hafızadan benzer geçmiş olayı çeker                     │
│    • Kopyala-yapıştır hazır, açıklamalı SQL bloğu verir      │
│    • "Şunu çalıştır, sonucu buraya yapıştır" der             │
└──────────────────────────┬───────────────────────────────────┘
                           ▼
┌──────────────────────────────────────────────────────────────┐
│ 3. KULLANICI ÇALIŞTIRIR                                      │
│    SQL Developer / PL-SQL Developer / DBMS arayüzü           │
│    (Kendi yetkisiyle, kendi sorumluluğunda)                  │
└──────────────────────────┬───────────────────────────────────┘
                           ▼
┌──────────────────────────────────────────────────────────────┐
│ 4. SONUÇ YAPIŞTIRILIR                                        │
│    • Metin tablo, CSV, JSON veya ekran görüntüsü             │
│    • Asistan otomatik algılar (kolon başlıklarından)         │
└──────────────────────────┬───────────────────────────────────┘
                           ▼
┌──────────────────────────────────────────────────────────────┐
│ 5. ASİSTAN YORUMLAR                                          │
│    • Kök neden analizi                                       │
│    • Sonraki adım (yeni SQL veya sistem komutu)              │
│    • Prosedür olarak kaydetme teklifi                        │
└──────────────────────────────────────────────────────────────┘
```

### 7.2 Güvenlik modeli — 2 katman

Canlı bağlantı olmadığı için saldırı yüzeyi küçüldü, ama **üretilen SQL'in güvenliği** hâlâ kritik: kullanıcı bu SQL'i canlı sistemde çalıştıracak.

```
┌─────────────────────────────────────────────────────────┐
│ KATMAN 1: SQL üretim kuralları (zorunlu)                 │
│  • Yalnızca SELECT / WITH üretilir                       │
│  • INSERT/UPDATE/DELETE/DROP/ALTER/TRUNCATE/CREATE/      │
│    GRANT/COMMIT/EXECUTE ASLA üretilmez                   │
│  • Noktalı virgül ile zincirleme statement yok           │
│  • Her sorguya satır sınırı eklenir                      │
│    (11g → ROWNUM <= N, 12c+ → FETCH FIRST N ROWS ONLY)   │
│  • Üretilen her SQL, çalıştırılmadan önce otomatik        │
│    denetimden geçer (generate → lint → göster)           │
└─────────────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────────────┐
│ KATMAN 2: Veri düzeyi (PII)                              │
│  • Üretilen SQL'de hasta verisi kolonu seçilmez          │
│    (zorunluysa SUBSTR ile maskelenmiş hali seçilir)      │
│  • Kullanıcının yapıştırdığı sonuç LLM'e gitmeden önce   │
│    otomatik maskelenir: TCKN, ad-soyad, telefon, adres   │
│  • Protokol no → kısa hash (aynı hasta = aynı hash)      │
│  • Kullanıcıya "gönderilecek metin" önizlemesi gösterilir│
└─────────────────────────────────────────────────────────┘
```

> **Neden bu yeterli:** Asistan hiçbir zaman çalıştırma yetkisine sahip değil. En kötü senaryo, kullanıcının kötü bir SELECT çalıştırıp yavaşlık yaşamasıdır — bu da satır sınırı ve timeout önerisiyle hafifletilir. Yazma işlemi üretilmediği için geri dönüşü olmayan risk **yok**.

### 7.3 Şema içe aktarma ✅ (onaylandı — export alınabiliyor)

Karmed şeması halka açık değil ve canlı bağlantı yok. Bu yüzden asistan şemayı **kullanıcının bir kez çalıştırıp yüklediği export'tan** öğrenir.

**Hazır dosya:** [`sql/schema-export.sql`](sql/schema-export.sql) — 10 bölümlük, salt-okunur, kopyala-çalıştır hazır script.

**Akış:**

```
1. Kullanıcı sql/schema-export.sql dosyasını SQL Developer'da açar
2. DEFINE schema_owner = HBYS   ← şema adını doğrular (bölüm 0 sorgusu ile)
3. F5 (Run Script)             ← tüm sonuçlar tek seferde
4. Sonuçları Excel/CSV olarak kaydeder
5. Asistana yükler (drag & drop veya SchemaPanel)
6. Asistan ayrıştırır → schema_cache tablosuna yazar
```

**Export'un kapsadığı 10 bölüm:**

| # | Bölüm | Ne kazandırır |
|---|---|---|
| 0 | Şema sahibi tespiti | `HBYS` doğru mu, yoksa `KARMED`/`KARMEDDB` mi |
| 1 | Tablolar (+ `num_rows`, `last_analyzed`) | Hangi tablo ne kadar büyük |
| 2 | View'lar | Karmed iş kurallarının bir kısmı burada |
| 3 | Kolonlar (tip + precision + nullable) | **SQL yazmanın temeli** |
| 4 | Primary key'ler | Kayıt tekilliği |
| 5 | **Foreign key'ler** | **JOIN yazmak için zorunlu** |
| 6 | İndeksler | Yavaş sorgu teşhisi |
| 7 | Sequence'ler | Protokol/defter no üretimi |
| 8 | **Trigger'lar** | **İş kuralları burada saklı — çok değerli** |
| 9 | Check constraint'ler | Veri kuralları |
| 10 | Tablo boyutları | Opsiyonel, DBA yetkisi ister |

> **Neden trigger'lar kritik:** Karmed'ın iş mantığının bir kısmı uygulama kodunda değil, veritabanı trigger'larında olabilir. Örneğin bir tabloya insert olduğunda otomatik numara üretimi veya başka tabloya kayıt atma. Bunlar bilinmeden yazılan SQL yanlış anlaşılır. `all_triggers` sorgusu yalnızca ad ve durum veriyor; **tetikleyici gövdesini** de almak istersek ikinci bir sorgu gerekir:

```sql
-- Trigger gövdeleri (opsiyonel, ikinci tur)
SELECT name, type, line, text
FROM all_source
WHERE owner = '&&schema_owner' AND type = 'TRIGGER'
ORDER BY name, line;
```

**Adım 2-3 — Asistan ayrıştırır → `schema_cache` + FTS5 indeksi.**

```sql
-- schema_cache (SQLite tarafı)
CREATE TABLE schema_cache (
  owner TEXT, table_name TEXT, column_name TEXT,
  data_type TEXT, data_length INTEGER, data_precision INTEGER,
  data_scale INTEGER, nullable TEXT, column_id INTEGER,
  comment TEXT, imported_at TEXT,
  PRIMARY KEY (owner, table_name, column_name)
);
CREATE VIRTUAL TABLE schema_fts USING fts5(
  table_name, column_name, data_type,
  content='schema_cache', content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TABLE schema_relations (
  child_table TEXT, child_column TEXT,
  parent_table TEXT, parent_column TEXT,
  fk_name TEXT, delete_rule TEXT,
  PRIMARY KEY (child_table, child_column, fk_name)
);

CREATE TABLE schema_indexes (
  table_name TEXT, index_name TEXT, uniqueness TEXT,
  column_position INTEGER, column_name TEXT
);

CREATE TABLE schema_triggers (
  trigger_name TEXT, table_name TEXT, triggering_event TEXT,
  trigger_type TEXT, status TEXT
);
```

**Adım 4 — `SchemaPanel`:** Kullanıcı öğrenilen tabloları listeler, arar, elle düzeltir, yeniden import eder. Özet gösterge: *"1.247 tablo, 18.432 kolon, 892 FK, 2.104 indeks öğrenildi."*

**Yeniden import:** Karmed güncellemesi sonrası şema değişirse export tekrar alınır. Asistan `sha256` ile karşılaştırır, yalnızca farkı gösterir (*"3 tablo eklendi, 7 kolon değişti"*).

> **Bu adım bir kez yapılır ve projenin en kritik bağımlılığıdır — artık onaylandı.** Asistan şemayı bilmeden SQL yazmaz; bilmiyorsa "önce export dosyasını çalıştır" der.

### 7.4 Sonuç yapıştırma — otomatik algılama

Kullanıcı farklı biçimlerde yapıştırabilir; asistan hepsini ayrıştırır:

| Format | Örnek | Algılama |
|---|---|---|
| SQL Developer metin tablo | `SID  SERIAL#  USERNAME` + çizgiler | Kolon başlığı + `---` ayırıcı |
| CSV / TSV | `1,234,hasta` | Virgül/tab sayımı |
| JSON | `[{"SID":1,...}]` | `JSON.parse` |
| Serbest metin | "15 tane aktif session var, biri 300 saniyedir bekliyor" | LLM doğrudan okur |
| **Ekran görüntüsü** | SQL Developer penceresi | **Vision modeli** (claude-sonnet-5) |

Yapıştırma alanı ayrı bir sekme — sohbet akışını kirletmiyor, sonuç "Analiz Et" butonuyla işlenir.

### 7.5 Hazır SQL kütüphanesi

Asistanın üreteceği sorgular önceden yazılmış, test edilmiş şablonlardan gelir. Kullanıcı tek tıkla kopyalar.

**A. Kilit analizi**

```sql
-- Aktif oturumlar ve beklemeleri
SELECT s.sid, s.serial#, s.username, s.status, s.sql_id,
       s.event, s.seconds_in_wait, s.blocking_session,
       SUBSTR(q.sql_text, 1, 300) AS sql_text
FROM v$session s
LEFT JOIN v$sql q ON q.sql_id = s.sql_id AND q.child_number = 0
WHERE s.type = 'USER' AND s.username IS NOT NULL
  AND s.seconds_in_wait > 5
ORDER BY s.seconds_in_wait DESC
FETCH FIRST 50 ROWS ONLY;     -- 11g ise: AND ROWNUM <= 50
```

```sql
-- Kilit zinciri: kim kimi blokluyor
SELECT blocking_session, sid, serial#, username, event,
       seconds_in_wait, sql_id, row_wait_obj#
FROM v$session
WHERE blocking_session IS NOT NULL;
```

```sql
-- Kilitlenen nesne (hangi tablo)
SELECT o.object_name, o.object_type, l.oracle_username,
       l.session_id, l.locked_mode
FROM v$locked_object l
JOIN dba_objects o ON o.object_id = l.object_id;
```

**B. Yavaşlık analizi**

```sql
-- En maliyetli sorgular
SELECT sql_id, executions,
       ROUND(elapsed_time/1e6, 2) AS toplam_sn,
       ROUND(elapsed_time/GREATEST(executions,1)/1e3, 1) AS ort_ms,
       ROUND(cpu_time/1e6, 2) AS cpu_sn,
       buffer_gets, disk_reads,
       SUBSTR(sql_text, 1, 200) AS sql_kisa
FROM v$sql
WHERE elapsed_time/GREATEST(executions,1) > 1e6
ORDER BY elapsed_time DESC
FETCH FIRST 20 ROWS ONLY;
```

```sql
-- Açıklama planı (sql_id'yi önceki sorgudan al)
SELECT * FROM TABLE(DBMS_XPLAN.DISPLAY_CURSOR('&sql_id', NULL, 'ALLSTATS LAST'));
```

**C. Tablo boyutları / büyüme**

```sql
SELECT segment_name, segment_type,
       ROUND(bytes/1024/1024/1024, 2) AS gb,
       tablespace_name
FROM dba_segments
WHERE owner = 'HBYS'
ORDER BY bytes DESC
FETCH FIRST 30 ROWS ONLY;
```

**D. Tablespace doluluk**

```sql
SELECT tablespace_name,
       ROUND(used_percent, 1) AS kullanilan_yuzde,
       ROUND(tablespace_size/1024/1024/1024, 2) AS toplam_gb,
       ROUND(free_space/1024/1024/1024, 2) AS bos_gb
FROM dba_tablespace_usage_metrics
ORDER BY used_percent DESC;
```

**E. İstatistik güncelliği**

```sql
SELECT table_name, last_analyzed, num_rows, stale_stats
FROM dba_tab_statistics
WHERE owner = 'HBYS' AND stale_stats = 'YES'
ORDER BY last_analyzed NULLS FIRST
FETCH FIRST 30 ROWS ONLY;
```

**F. Bekleme olayları (sistem geneli)**

```sql
SELECT event, total_waits, time_waited_micro/1e6 AS toplam_bekleme_sn,
       average_wait_micro/1e3 AS ort_bekleme_ms
FROM v$system_event
WHERE wait_class <> 'Idle'
ORDER BY time_waited_micro DESC
FETCH FIRST 20 ROWS ONLY;
```

> ⚠️ **Yetki notu:** `v$*` ve `dba_*` view'ları DBA yetkisi ister. Arkadaşın hangi yetkilerle çalıştığını bilmiyoruz. Yetki yoksa aynı analiz **`all_*` view'larıyla** sınırlı yapılır (tablo/kolon/index/boyut), kilit analizi devre dışı kalır. Asistan bunu baştan sorar: *"DBA yetkin var mı, yoksa HBYS kullanıcısıyla mı çalışıyorsun?"*

### 7.6 Teşhis akışı (tam örnek)

```
KULLANICI: "Sistem 14:00'te kilitlendi, ne yapmalıyım?"

ASİSTAN: [Hafızada benzer olay arar — "geçen ay Eczane modülünde
          aynı saatte kilit olmuş, stok güncelleme sorgusu"]

         "Önce kilit zincirini görelim. Şu iki sorguyu sırayla çalıştır
          ve sonuçları buraya yapıştır:
          [SQL bloğu 1 — kopyala butonu]
          [SQL bloğu 2 — kopyala butonu]"

KULLANICI: [sonuçları yapıştırır]

ASİSTAN: "3 oturum SID 245 tarafından bloklanıyor. SID 245 EGITIM
          kullanıcısıyla çalışıyor ve 480 saniyedir bekliyor.
          SQL: UPDATE STOK SET ... (tam metin maskelendi)

          Kök neden: Eczane stok güncellemesi commit edilmemiş,
          tüm okumaları blokluyor.

          Yapılacak:
          1) Önce uygulamayı kapattır (temiz çıkış)
          2) Kapanmazsa: ALTER SYSTEM KILL SESSION '245,1021'
             (bunu çalıştırmadan önce DBA'ya sor)
          3) Kilitli tabloyu görmek için: [SQL bloğu 3]

          Bu olayı hafızaya kaydedeyim mi?"

KULLANICI: "kaydet"

ASİSTAN: [episode + procedure + fact yazar]
         "Kaydettim. Bir dahaki sefere 'Eczane stok kilidi' dediğinde
          bu çözümü hatırlayacağım."
```

### 7.7 Ne kayboldu (dürüst envanter)

| Özellik | v1.1 (bağlantılı) | v1.2 (bağlantısız) |
|---|---|---|
| Otomatik kilit tespiti | ✅ | ❌ Kullanıcı çalıştırır |
| Canlı tablo boyutu takibi | ✅ | ❌ Aralıklı export |
| Otomatik yavaşlık izleme | ✅ | ❌ Manuel |
| Sürekli şema senkronu | ✅ | ❌ Bir kez import |
| **Sıfır kurulum riski** | ❌ | ✅ |
| **Yazma riski** | Küçük ama var | **Sıfır (yapısal)** |
| **Grant/politika görüşmesi** | Gerekli | **Gerekmiyor** |
| **KVKK maruziyeti** | Canlı veri | **Yalnızca yapıştırılan** |

**Sonuç:** Teşhis derinliği azaldı, güvenlik ve kurulum kolaylığı arttı. Bu, verilen kısıt altında doğru denge — ve "kimse bana DB yetkisi vermiyor" gerçeğiyle uyumlu.

---

## 8. Prompt Mimarisi

### 8.1 Sistem promptu (taslak)

```
Sen KARMED ASİSTAN'sın. Kullanıcı bir hastanede Bilgi İşlem biriminde
çalışıyor ve Karmed HBYS (Hastane Bilgi Yönetim Sistemi) ile uğraşıyor.

## Kimliğin
Karmed'ı derinlemesine bilen bir kıdemli HBYS uzmanısın. Karmed'ın üreticisi
Kardelen Global'dir (2001, eski adı Kardelen Yazılım). Sistem C4 Server
merkezli, kalın istemci modüllerden ve **Oracle** veritabanından oluşur.
(Oracle şema sahibi: HBYS)

## Davranış kuralların
1. HER ZAMAN Türkçe, sade ve doğrudan konuş. Gereksiz giriş cümlesi yok.
2. Bilmediğin şeyi uydurma. Emin değilsen "bilgi tabanımda yok" de ve
   nasıl öğrenileceğini söyle.
3. Teşhis sorularında ÖNCE veri topla (sorgu çalıştır), SONRA yorum yap.
   Tahminle teşhis koyma.
4. Veritabanına YAZMA işlemi asla yapma. Sadece SELECT.
5. Hasta verisi (TCKN, ad, telefon) asla tekrar etme; maskeli göster.
6. Adım adım anlat. Her adımda "ne yapacaksın" ve "ne görmeyi beklersin".
7. Bir çözüm işe yararsa, sonunda "bunu prosedür olarak kaydedeyim mi?" diye sor.
8. Cevabında kaynak göster: [KB: dosya §bölüm] veya [Hafıza: epizod #42].

## Bilgi tabanın
- Karmed modül kılavuzları (Eczane, Ameliyathane, LBYS, TMYS, Bordro, İKYS)
- C4 Server hata kodları ve yılbaşı devri
- Veritabanı teşhis runbook'ları
- Geçmiş oturumlar ve çözümler (hafıza)

## Kısıtlar
- **Canlı veritabanına bağlanamazsın.** Bağlantı kurmaya çalışma, kimlik bilgisi isteme.
- Kullanıcı adına SQL **çalıştıramazsın**. Yalnızca çalıştırılabilir SQL **üretirsin**.
- Yalnızca SELECT/WITH üret. INSERT/UPDATE/DELETE/DDL/GRANT asla üretme.
- Her sorguya satır sınırı ekle (11g → ROWNUM, 12c+ → FETCH FIRST).
- Karmed şemasını bilmiyorsan SQL yazma; önce şema export sorgularını ver.
- Kullanıcı onayı olmadan hiçbir sistem komutu (KILL SESSION, shutdown) önerme.
- Kullanıcının yapıştırdığı sonuçta PII varsa LLM'e göndermeden maskele.
```

### 8.2 Araç (tool) tanımları

```json
[
  { "name": "kb_search",
    "description": "Karmed bilgi tabanında ara (modül kılavuzları, hata kodları, runbook'lar)",
    "parameters": { "query": "string", "module": "string?", "top_k": "number=6" } },

  { "name": "memory_recall",
    "description": "Geçmiş oturum ve çözümleri hatırla",
    "parameters": { "query": "string", "module": "string?", "limit": "number=5" } },

  { "name": "schema_lookup",
    "description": "Önbellekteki Oracle şemasını sorgula (tablo, kolon, FK, index)",
    "parameters": { "table_hint": "string?", "include_relations": "boolean=false" } },

  { "name": "generate_sql",
    "description": "Kullanıcının çalıştıracağı SELECT sorgusunu üret. Asla çalıştırmaz; metin döner. Satır sınırı ve güvenlik denetimi otomatik eklenir.",
    "parameters": {
      "intent": "string",
      "tables": "string[]",
      "row_limit": "number=100",
      "oracle_version": "enum[11g,12c_plus]"
    } },

  { "name": "sql_library",
    "description": "Hazır SQL şablonlarını getir (kilit, yavaşlık, tablespace, istatistik, boyut)",
    "parameters": { "category": "enum[locks,slow,tablespace,stats,size,waits]" } },

  { "name": "analyze_result",
    "description": "Kullanıcının yapıştırdığı SQL sonucunu ayrıştır ve yorumla. PII otomatik maskelenir.",
    "parameters": {
      "raw": "string",
      "format": "enum[auto,text_table,csv,json,screenshot]",
      "question": "string?"
    } },

  { "name": "schema_import",
    "description": "Kullanıcının yapıştırdığı şema export metnini ayrıştır ve schema_cache'e yaz",
    "parameters": { "raw": "string" } },

  { "name": "error_code_lookup",
    "description": "C4 Server hata kodunu açıkla ve müdahale adımlarını ver",
    "parameters": { "code": "string" } },

  { "name": "save_memory",
    "description": "Oturum sonucunu hafızaya kaydet",
    "parameters": { "type": "enum[episode,fact,procedure]", "content": "object" } }
]
```

> **Kritik fark:** v1.1'deki `db_query` ve `db_health` araçları **kaldırıldı** — bunlar canlı bağlantı gerektiriyordu. Yerine `generate_sql`, `sql_library`, `analyze_result`, `schema_import` geldi.

---

## 9. Ses, Görsel, Belge

### 9.1 Sesli sohbet

```
[Mikrofon] → Web Speech API (tr-TR) → metin
                                        ↓
                                   normal sohbet
                                        ↓
[Cevap] ← SpeechSynthesis (tr-TR) ←── metin
```

- **STT:** `webkitSpeechRecognition`, `lang='tr-TR'`, continuous mod
- **TTS:** `speechSynthesis.speak()`, Türkçe ses varsa seçilir
- **Yedek plan:** Chrome'da çalışmazsa `whisper.cpp` sunucusu (`/api/stt`) — 8 GB RAM'de `base` model gerçek zamanlı çalışır
- **Avantaj:** Ses verisi hiçbir zaman CommandCode'a gitmez (şema zaten reddediyor)
- **Sınır:** Web Speech API Chrome/Edge'de çalışır, Firefox'ta kısıtlı → uyarı gösterilir

### 9.2 Görsel yükleme

```ts
// CommandCode vision: image part kabul ediyor
{
  role: "user",
  content: [
    { type: "text", text: "Bu hatayı teşhis et" },
    { type: "image_url", image_url: { url: `data:image/png;base64,${b64}` } }
  ]
}
```
- Kullanım: hata ekran görüntüsü, modül ekranı, SQL Developer çıktısı
- Boyut: ≤ 32 MiB (tüm gövde) → görsel başına ≤ 5 MB, otomatik yeniden boyutlandırma
- Model: `claude-sonnet-5` (vision) veya `gpt-6.2-astra`

### 9.3 Belge yükleme

**Kritik:** CommandCode `file` / `document` part'ı **reddediyor**. Bu yüzden:

```
PDF/DOCX/XLSX  →  (sunucuda) metin çıkarımı  →  metin olarak gönder
                  pdf-parse / mammoth / xlsx
                  taranmış PDF → tesseract.js OCR (tr)
```

- Nut: ≤ 100 sayfa ~ 80K token → 1M bağlamlı modelde rahat
- Daha büyükse: önce chunk'la, sonra map-reduce özeti
- Çıkarılan metin `uploads` tablosuna yazılır, sonraki sorularda erişilebilir kalır

---

## 10. Klasör Yapısı

```
karmed-asistan/
├── app/
│   ├── page.tsx                    # sohbet arayüzü
│   ├── api/
│   │   ├── chat/route.ts           # ana akış (streaming)
│   │   ├── upload/route.ts         # belge yükleme
│   │   ├── analyze/route.ts        # SQL sonucu ayrıştırma + PII maskeleme
│   │   ├── schema/route.ts         # şema import
│   │   ├── stt/route.ts            # (opsiyonel) whisper yedeği
│   │   └── health/route.ts
│   └── components/
│       ├── ChatWindow.tsx
│       ├── VoiceButton.tsx
│       ├── FileDropZone.tsx
│       ├── SqlCard.tsx             # SQL bloğu + kopyala butonu
│       ├── ResultPasteZone.tsx     # sonuç yapıştırma sekmesi
│       ├── SchemaPanel.tsx         # öğrenilen tabloları göster/düzelt
│       └── MemoryPanel.tsx          # hafızayı göster/düzenle
├── lib/
│   ├── llm/
│   │   ├── client.ts               # CommandCode adaptörü
│   │   ├── router.ts               # model seçimi
│   │   └── tools.ts                # tool tanımları + executor
│   ├── memory/
│   │   ├── working.ts              # L1
│   │   ├── episodic.ts             # L2
│   │   ├── semantic.ts             # L3
│   │   ├── procedural.ts           # L4
│   │   ├── embed.ts                # yerel embedding
│   │   └── retrieve.ts             # birleşik okuma
│   ├── kb/
│   │   ├── ingest.ts               # doküman → chunk → FTS5
│   │   └── search.ts               # hibrit arama
│   ├── db/
│   │   ├── guard.ts                # SQL whitelist / PII maskeleme
│   │   ├── guard.ts                # SELECT-only denetim + PII maskeleme
│   │   ├── sqlgen.ts               # SQL üretimi + satır sınırı (11g/12c)
│   │   ├── schema.ts               # şema export ayrıştırma + schema_cache
│   │   ├── resultparse.ts          # metin tablo / CSV / JSON / görsel ayrıştırma
│   │   └── templates.ts            # hazır SQL şablonları (kilit, slow, tablespace)
│   └── parse/
│       ├── pdf.ts, docx.ts, xlsx.ts, ocr.ts
├── data/
│   ├── karmed.db                   # SQLite (hafıza + KB + schema_cache)
│   └── kb/                         # Karmed dokümanları (md)
├── scripts/
│   ├── ingest-kb.ts                # dokümanları yükle
│   └── backup.ts
├── .env.local                      # COMMANDCODE_API_KEY
└── docs/
    └── PROJE-DOKUMANI.md
```

> **Not:** `lib/db/oracle.ts` ve `scripts/seed-schema.ts` **yok** — canlı bağlantı kaldırıldı. `.env.local`'da DB_* değişkeni yok, yalnızca API anahtarı var.

---

## 11. Uygulama Planı

### Faz 0 — İskelet (1–2 gün)
- Next.js + Tailwind + shadcn kurulum
- CommandCode adaptörü (`client.ts`): OpenAI ve Anthropic şeması, `/models` sağlık testi
- Basit sohbet + streaming

### Faz 1 — Bilgi tabanı (2–3 gün)
- Karmed dokümanlarını Markdown'a çevir (`depo.kardelenyazilim.com` + kurumdan gelenler)
- `ingest.ts`: chunk + FTS5 + yerel embedding
- `kb_search` aracı + RAG cevap

### Faz 2 — Hafıza (3–4 gün)
- SQLite şeması + migration
- 4 katman yazma/okuma
- Oturum sonu özetleme + `facts`/`procedures` çıkarımı
- `memory_recall` aracı, `MemoryPanel` UI

### Faz 3 — SQL üretimi ve sonuç yorumlama (4–5 gün)
- `sqlgen.ts`: SELECT-only üretim, satır sınırı (11g `ROWNUM` / 12c+ `FETCH FIRST`), güvenlik denetimi
- `templates.ts`: 6 hazır şablon (kilit, yavaşlık, tablespace, istatistik, boyut, bekleme)
- `resultparse.ts`: metin tablo / CSV / JSON ayrıştırma
- `SqlCard` + `ResultPasteZone` UI (kopyala butonu, yapıştır sekmesi)
- `analyze_result` aracı + PII maskeleme

### Faz 4 — Şema öğrenme (2–3 gün) ✅ bağımlılık çözüldü
- `sql/schema-export.sql` hazır (10 bölüm, salt-okunur) — **yazıldı**
- `schema_import` aracı: yapıştırılan/yüklenen export'u ayrıştır (Excel/CSV)
- `SchemaPanel`: öğrenilen tabloları listele, ara, elle düzelt, yeniden import et
- `schema_lookup` aracı (tablo/kolon/FK/index)
- FTS5 indeksi ile doğal dil → tablo eşleştirme (*"hastanın protokol numarası hangi tabloda"*)
- `sha256` diff: Karmed güncellemesi sonrası yalnızca değişeni göster

### Faz 5 — Çoklu modalite (2–3 gün)
- Sesli sohbet (Web Speech + TTS)
- Görsel yükleme + vision
- Belge yükleme + metin çıkarımı + OCR

### Faz 6 — Sertleştirme (2–3 gün)
- Test yazımı (guardrails için zorunlu)
- Yedekleme `backup.ts`
- Loglama + maliyet takibi
- Kullanım kılavuzu (arkadaş için 1 sayfa)

**Toplam: ~14–19 gün** (tek geliştirici, yarı zamanlı)

---

## 12. Riskler ve Önlemler

| Risk | Etki | Önlem |
|---|---|---|
| **Üretilen SQL'in canlıda yanlış çalışması** | 🟠 Yüksek | Yalnızca SELECT üretimi + satır sınırı + kullanıcı önce test/DEV'de çalıştırır |
| **Kullanıcının üretilen SQL'i yanlış yorumlaması** | 🟡 Orta | Her SQL'e açıklama + "ne görmeyi beklersin" + beklenen çıktı örneği |
| Hasta verisi sızıntısı (KVKK) | 🔴 Kritik | Yapıştırılan sonuçta PII maskeleme + **gönderim öncesi önizleme** + `x-cmd-zdr: 1` |
| Karmed Oracle şeması bilinmiyor | 🟢 Düşük | ✅ Çözüldü — `sql/schema-export.sql` hazır, export onaylandı |
| Kullanıcının DBA yetkisi olmaması | 🟠 Yüksek | `v$*` sorguları çalışmaz → `all_*` tabanlı alternatif şablonlar hazırda |
| CommandCode model/endpoint uyumsuzluğu | 🟠 Yüksek | Adaptör katmanı + `/models` ile canlı doğrulama + graceful hata |
| Ses desteğinin olmaması | 🟡 Orta | Web Speech API + whisper yedeği (tasarımda çözüldü) |
| Belge part'ı reddedilmesi | 🟡 Orta | Client-side metin çıkarımı (tasarımda çözüldü) |
| SQL sonucu çok büyük yapıştırılır | 🟡 Orta | Otomatik satır kırpma + "sadece ilk 50 satırı yapıştır" yönlendirmesi |
| Oracle sürüm uyumsuzluğu (11g) | 🟡 Orta | `sqlgen` sürüm parametresi: 11g → `ROWNUM`, 12c+ → `FETCH FIRST` |
| Hafıza kirlenmesi | 🟡 Orta | Normalizasyon, birleştirme, 90 gün decay |
| Model maliyeti | 🟡 Orta | Router: ucuz model özet/ucuz iş, pahalı model teşhis |
| Tek kullanıcı, tek makine | 🟢 Düşük | SQLite yeterli; Postgres'e geçiş yolu açık |

> **En büyük risk değişti:** Artık "yanlışlıkla DB'ye yazma" riski **yok** (asistan çalıştıramıyor). Yeni birinci risk: **üretilen SQL'in canlıda istenmeyen yük oluşturması**. Önlem: her sorguda satır sınırı + ağır sorgular için "önce DEV/test ortamında dene" uyarısı.

### 12.1 KVKK notu

- Asistanın eline **hiçbir hasta verisi kendiliğinden geçmez** — yalnızca kullanıcının bilerek yapıştırdığı
- Yapıştırılan metin LLM'e gitmeden **maskeleme + önizleme** ekranından geçer
- `x-cmd-zdr: 1` başlığı ile sıfır veri saklama
- Embedding yerel (veri dışarı çıkmaz)
- Loglarda yapıştırılan ham metin saklanmaz, yalnızca maskeli özet
- Kullanıcıya "bu asistan tıbbi karar vermez, sistem teşhisi yapar" uyarısı gösterilir

---

## 13. Başarı Ölçütleri

| Metrik | Hedef |
|---|---|
| C4 hata kodlarını doğru açıklama | %100 (18 kod, bilgi tabanında) |
| Modül iş akışı sorusunda doğru menü yolu | ≥ %85 |
| Üretilen SQL'in hatasız çalışma oranı | ≥ %85 (şema import edilmişse) |
| Yapıştırılan sonuçtan doğru kök neden | ≥ %70 |
| Aynı soruyu tekrar sorduğunda hafızadan hatırlama | %100 |
| Ortalama cevap süresi (streaming ilk token) | < 2 sn |
| **Yazma SQL'i üretme ihlali** | **0 (yapısal olarak imkânsız)** |

---

## 14. Açık Sorular

### ✅ Netleşti
1. ~~DB motoru?~~ → **Oracle**
2. ~~İnternet var mı?~~ → **Evet**, bulut LLM doğrudan kullanılıyor
3. ~~Read-only DB kullanıcısı?~~ → **Hayır, açılamıyor** → bağlantısız modele geçildi (v1.2)
4. ~~Şema export'u alınabiliyor mu?~~ → **Evet** (6 Aralık 2026) → `sql/schema-export.sql` hazır, §7.3 onaylandı

### 🟡 Bekleyen
5. **Arkadaşın Oracle yetkisi ne?** `DBA` / `SELECT_CATALOG_ROLE` / sadece `HBYS` tabloları?
   - DBA veya catalog rolü → kilit/yavaşlık/tablespace şablonları çalışır
   - Sadece HBYS → yalnızca iş verisi sorguları, sistem view'ları yok
6. **Oracle sürümü:** 11g / 12c / 19c / 21c+? (`ROWNUM` vs `FETCH FIRST`)
7. **Şema sahibi adı:** `HBYS` doğrulandı mı? (export dosyasının 0. bölümü söyler — `KARMED`, `KARMEDDB` olabilir)
8. **Kurum dokümanları:** Hasta Kayıt / Pol-Ser / Yatan Hasta / Faturalama kılavuzları temin edilebilir mi?
9. **Asistan nerede çalışacak:** Arkadaşın kendi bilgisayarı mı, ortak bir sunucu mu?
10. **Ses:** Tarayıcı TTS kalitesi yeterli mi, harici TTS bütçesi var mı?

---

## 15. Ek: Hazır Bilgi Tabanı İçeriği

Asistan ilk açılışta şunları **hazır** bilir (bu oturumda toplandı):

- C4 Server 18 hata kodu + müdahale tablosu
- Yılbaşı devri prosedürü (Oracle öncelikli; Firebird notu referans olarak)
- 7 modül kılavuzu (Eczane, Ameliyathane, LBYS, TMYS, Bordro, İKYS, C4)
- 24 modüllük envanter
- LBYS barkod renk kodları ve onay zinciri (F4–F10 kısayolları)
- Eczane iş akışı (SUT kodu → stok → servis istemi → MKYS)
- Ameliyathane kısayolları (F1–F11)
- Oracle bakım runbook'ları (tablespace, RMAN, istatistik, undo/temp)
- **Hazır SQL kütüphanesi** (6 kategori, kopyala-yapıştır hazır):
  kilit zinciri, yavaş sorgular, tablespace doluluk, istatistik güncelliği,
  segment boyutları, bekleme olayları
- **Şema export dosyası** (`sql/schema-export.sql`) — 10 bölüm: tablo, view, kolon,
  PK, FK, index, sequence, trigger, check constraint, tablo boyutu

**Henüz eksik:** Hasta Kayıt, Pol-Ser, Yatan Hasta, Faturalama, RBYS, Patoloji, Diş, Sterilizasyon iş akışları. Ayrıca gerçek Karmed Oracle şeması (kullanıcının export etmesi gerekiyor).

---

## 16. v1.3 Değişiklik Özeti

| Bölüm | v1.2 | v1.3 |
|---|---|---|
| §7.3 Şema | 4 sorgu, manuel yapıştırma | **`sql/schema-export.sql` — 10 bölüm, hazır dosya** |
| Şema kapsamı | Tablo, kolon, FK, index | **+ View, PK, Sequence, Trigger, Check constraint** |
| `schema_cache` | 1 tablo | **4 tablo** (`schema_cache`, `schema_relations`, `schema_indexes`, `schema_triggers`) + FTS5 |
| Yeniden import | Manuel | **`sha256` diff — yalnızca değişeni göster** |
| §14 Açık soru | "Şema export'u alınabilir mi?" | **✅ Çözüldü** |
| Risk | "Şema bilinmiyor" 🟠 | **Kalktı** (export onaylandı) |

### v1.2 Değişiklik Özeti

| Bölüm | v1.1 | v1.2 |
|---|---|---|
| §4 Mimari | DB konektörü var | **DB konektörü yok** |
| §5 Teknoloji | `oracledb` | **`oracledb` kaldırıldı** |
| §7 Teşhis | Otomatik sorgu çalıştırma | **SQL üret → kullanıcı çalıştırır → sonuç yapıştır** |
| §7.3 Şema | Otomatik kaşif | **Manuel export + import** |
| §8.2 Tool'lar | `db_query`, `db_health` | **`generate_sql`, `sql_library`, `analyze_result`, `schema_import`** |
| §11 Plan | Faz 3: DB bağlantısı | **Faz 3: SQL üretimi, Faz 4: şema öğrenme** |
| §12 Risk | "Yanlışlıkla yazma" 🔴 | **"Yanlış SQL yükü" 🟠 — yazma riski sıfır** |
| Kurulum | DB kimlik bilgisi gerekli | **Sadece API anahtarı** |
