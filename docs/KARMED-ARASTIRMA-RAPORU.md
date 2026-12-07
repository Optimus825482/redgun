# KARMED Hastane Otomasyonu (HBYS) — Araştırma Raporu

**Tarih:** 5 Aralık 2026
**Kapsam:** Karmed Sağlık Bilgi Yönetim Sistemi'nin ne olduğu, teknik mantığı, modül yapısı, elde edilebilen kılavuzlar
**Kaynak durumu:** Açık kaynaklar (web araması, firma sitesi JS bundle, kamu hastanelerinin yayınladığı yardım dokümanları). Resmî/vendor kılavuzu halka açık değil.

---

## 1. Özet (Executive Summary)

**Karmed**, sağlık bilişiminde bir **HBYS/SBYS (Hastane/Sağlık Bilgi Yönetim Sistemi)** markasıdır. Üreticisi **Kardelen Global Bilgi Teknolojileri A.Ş.**'dir (2001'de kuruldu, merkez İstanbul; eski adı Kardelen Yazılım).

Kritik bulgular:

- Kamu HBYS pazarında **~%25 pay** iddiası; **190'ın üzerinde** sağlık kuruluşunda aktif kullanım.
- **HIMSS EMRAM Stage 6 ve Stage 7** dijital hastane kriterlerini karşılamak üzere tasarlandığı iddia ediliyor.
- Mimarî: **C4 Server** adlı merkezi bir uygulama sunucusu + **kalın istemci (smart client / EXE) modüller** + **web tabanlı (Web Karmed)** arayüz. Veritabanı olarak **Oracle** veya **Firebird** kullanılabiliyor.
- Modül bazlı gerçek kullanım kılavuzları **kamuya açık bir yardım sunucusunda** bulundu: `depo.kardelenyazilim.com/destek/yardim/`
- **Karmed'a özel resmî bir "kullanım kılavuzu" PDF'i internette yok.** Kılavuzlar hastane bazlı ve modül bazlı dağınık halde; en kapsamlı olanları **Eczane**, **Ameliyathane**, **LBYS (Laboratuvar)**, **TMYS (Taşınır Mal)**, **Bordro** ve **İKYS/PDKS** modüllerinde.

---

## 2. Üretici Firma

| Alan | Bilgi |
|---|---|
| Marka | Karmed (Karmed SBYS / Web Karmed) |
| Üretici | Kardelen Global Bilgi Teknolojileri A.Ş. |
| Eski ad | Kardelen Yazılım |
| Kuruluş | 2001 |
| Faaliyet | Sağlık bilgi sistemleri üretimi, özel yazılım, dijital dönüşüm danışmanlığı |
| Site | kardelenglobal.com (kardelenyazilim.com → 301 ile buraya) |
| Destek deposu | depo.kardelenyazilim.com |
| Ödüller | Deloitte Fast50 Turkey (2012), Bilişim 500 (2011, 2012) |
| Kamu alım kodu | DMO kataloğunda "KARMED SBYS 1-50 KULLANICI" (KAR01) |

**Kurumsal iddialar (firma sitesinden, doğrulanmamış):**
- Kamu HBYS pazarında %25 pay
- 190+ sağlık kuruluşu (başka bir sayfada "150'den fazla kamu ve özel sağlık tesisi")
- %99.9 sistem güvenilirliği
- HIMSS EMRAM Stage 6/7 tam uyum

> Not: karmed.com.tr, karmedgroup.com.tr, karmedmedikal.com **farklı firmalar** (kardiyoloji cihazı / medikal implant). HBYS ile ilgisi yok — isim benzerliği karışıklık yaratıyor.

---

## 3. Teknik Mimarî — "Mantığı Nasıl Çalışıyor?"

### 3.1 Katmanlar

```
┌──────────────────────────────────────────────────────────┐
│  İSTEMCİ KATMANI                                          │
│  • Kalın istemci modüller (EXE / smart client)            │
│    → Pol-Ser, Yatan Hasta, LBYS, RBYS, Eczane, Bordro...  │
│  • Web Karmed (tarayıcı arayüzü, 2FA destekli)            │
│    → dışarıdan/uzaktan erişim                             │
└─────────────────────────┬────────────────────────────────┘
                          │ TCP + XML mesajlaşma (checksum/hash doğrulamalı)
┌─────────────────────────▼────────────────────────────────┐
│  C4 SERVER (Merkezi Uygulama Sunucusu)                    │
│  • Modül yetkilendirme & lisans kontrolü                  │
│  • Versiyon takip sistemi (zorunlu güncelleme)            │
│  • Yılbaşı devir işlemleri (protokol/defter no sıfırlama) │
│  • Loglama, hata kodları                                  │
└─────────────────────────┬────────────────────────────────┘
                          │
┌─────────────────────────▼────────────────────────────────┐
│  VERİTABANI                                               │
│  • Oracle  (kurumsal ölçek)                               │
│  • Firebird / InterBase (Windows veya Linux, .GDB dosya)  │
└──────────────────────────────────────────────────────────┘
```

### 3.2 C4 Server — sistemin kalbi

Karmed'ın en kritik bileşeni. Tüm modüller C4 Server'a bağlanmadan açılmıyor. Görevleri:

- **Modül lisanslama:** Her modülün kodu ve sürümü C4 üzerinden doğrulanır. Hastane o modül için lisanslı değilse `-7 Tanımlanmamış modül kodu` hatası verir.
- **Versiyon zorlama:** İstemci dosyasının hash'i, tarihi ve sürüm aralığı sunucudaki `VerTakip.xml` ile eşleşmezse modül açılmaz (`-10` … `-17` hata kodları). Bu, kaçak/eski istemci kullanımını engelleyen bir kopya koruma mekanizması.
- **Zaman senkronizasyonu:** İstemci saati ile sunucu saati uyuşmazsa `-3` hatası. (Lisans atlatmayı engellemek için klasik bir önlem.)
- **Mali yıl devri:** "Yılbaşı işlemleri" butonu protokol numaraları, defter numaraları, icmal ve vezne numaralarını 1'e sıfırlar. 31 Aralık 23:50'de yapılması, öncesinde C4'ün duraklatılması ve veritabanının yedeklenmesi zorunlu tutuluyor.

**Hata kodu örnekleri (dokümandan birebir):**

| Kod | Anlamı | Çözüm |
|---|---|---|
| -101 | ExternalException / Harici hata | `C:\C_4` klasörü var mı, yazma izni var mı |
| -100 | C4 Server'a bağlanılamadı | Ağ ve sunucu servisi kontrolü |
| -99 | Modül kodu girilmemiş | Modül programcısına haber ver |
| -98 | Hash doğrulanamadı | EXE güncelle |
| -17 | Dosya boyutu geçersiz | VerTakip.xml geçersiz |
| -16 | Mesajlaşmada checksum uyumsuzluğu | Modül + C4 güncelle |
| -15 | C4 Server sürüm uyumsuz | C4 güncelle |
| -14 | XML hash uyumsuz | Kurum adındaki Türkçe karakteri kaldır |
| -7 | Tanımlanmamış modül kodu | Kurumun modül lisansını araştır |
| -3 | Sunucu/terminal saati uyumsuz | Saatleri eşitle |

### 3.3 Dağıtım modeli

Karmed, hastane sunucusuna **kurum içi (on-premise)** kuruluyor. Kamu hastaneleri kendi alt alan adlarında yayınlıyor:

- `sbys.vansaglik.gov.tr/Webkarmed/` (Van)
- `uzak.konyasm.gov.tr` (Konya)
- `altinovadh.saglik.gov.tr` (Altınova)
- `ozalpdh`, `adiyamanadsm`, `hendekdh` vb.

Sağlık Bakanlığı, HBYS'ye **Sağlık Bilişim ağı dışından** erişimi kapattığı için "Web Karmed" genelde yalnızca kurum ağı/VPN üzerinden çalışıyor.

---

## 4. Modül Envanteri

Karmed'ın yayımlanmış SBYS içindekiler dizininden derlenmiştir (24 ana başlık):

### Klinik modüller
| Modül | Kısaltma | İşlev |
|---|---|---|
| Hasta Kayıt | HBYS | Kayıt, kabul, protokol, kimlik |
| Poliklinik / Servis | Pol-Ser | Muayene, istem, recete, sevk |
| Yatan Hasta | — | Yatış, servis takip, taburculuk |
| Laboratuvar | LBYS | Numune, barkod, cihaz entegrasyonu, sonuç onay |
| Radyoloji | RBYS | PACS tabanlı görüntüleme ve raporlama |
| Patoloji | — | Patoloji numune ve rapor takibi |
| Eczane | — | Stok, servis istemi, SUT kodu, MKYS |
| Ameliyathane | — | Ameliyat dosyası, randevu, steril paket, ilaç sarf |
| Ameliyat Süreç Takip | — | Ameliyat süreç izleme |
| Yoğun Bakım | YBBYS (SivitCare) | Vital takip, cihaz verisi toplama |
| Diş | — | Diş kliniği iş akışı |
| Sterilizasyon | — | Steril paket döngüsü |
| Kan Bankası | — | Kan istem/stok (LBYS içinde) |
| Karar Destek | KDS | Klinik karar destek |
| Olay Afet Kaydı | — | Afet/acil durum kaydı |

### İdari / mali modüller
| Modül | İşlev |
|---|---|
| Faturalama | Hasta faturası, SUT, MEDULA entegrasyonu |
| TMYS | Taşınır mal yönetimi (giriş/çıkış fişi, MKYS, demirbaş) |
| Bordro | Personel özlük, hakediş, kesinti, ek ödeme, HAKUKS |
| İKYS + PDKS | Personel kartı, izin, terfi, vardiya, giriş-çıkış |
| İstatistik | Raporlama |
| Web Yönetici | Sistem yönetimi |
| KYS | Kalite yönetim sistemi |
| Uzaktan Eğitim | Personel eğitim modülü |
| KarAHBS | Aile hekimliği bilgi sistemi |

### Entegrasyonlar
- **MHRS** — doktor çalışma cetveli
- **e-Nabız** — SBYS entegrasyon kılavuzu mevcut (Bakanlık standardı)
- **MEDULA** — faturalama (hata kodları dokümante edilmiş)
- **SUT** — Sağlık Uygulama Tebliği kodları
- **MKYS** — Kamu Mal Yönetim Sistemi
- **PACS** — görüntü arşivi
- **Cihaz entegrasyonu** — Com Port / TCP Server / TCP Client / dosya tabanlı

---

## 5. Elde Edilen Kılavuzlar (Somut Dokümanlar)

`http://depo.kardelenyazilim.com/destek/yardim/` altında bulunan ve indirilen dokümanlar:

| Klasör | Doküman | Tarih | Kapsam |
|---|---|---|---|
| `/1000/` | C4 Server — Yılbaşı Devir İşlemleri + Hata Kodları | ~2014 | Oracle/Firebird devir adımları, terminal hata kodu tablosu |
| `/1400/` | **Ameliyathane Modülü Kullanıcı Kılavuzu** | 01.07.2012 | F1-F11 kısayolları, randevu, steril paket, ilaç sarf, kan istem |
| `/2000/` | **LBYS Kullanım Kılavuzu** + SSS | 01.07.2012 | Kan alma, barkod renk kodları, sonuç onay, cihaz/entegrasyon tanımları, kalite kontrol, antibiyogram |
| `/3000/` | **Eczane Modülü Kullanım Kılavuzu** | — | Ürün kartı, SUT kodu, stok giriş/çıkış, servis istemi, MKYS, imha |
| `/3100/` | **TMYS Taşınır Mal Modülü Kılavuzu** | 2017 | Taşınır/demirbaş giriş-çıkış, muayene raporu, MKYS, yılsonu |
| `/7100/` | **Bordro Modülü** | — | Özlük, hakediş, kesinti, ek ödeme, HAVUKS, sendika, icra |
| `/7200/` | **İKYS ve PDKS** | — | Personel kartı, özlük, izin, terfi, vardiya, yemek, PDKS |

Tüm bu dosyalar yerel olarak `karmed-docs/` klasörüne indirildi (HTML + düz metin çıkarımı).

**Ek olarak bulunan ama indirilemeyen kaynaklar:**
- `KarMed LBYSWS-2.1.21.pdf` — Laboratuvar web servis entegrasyon dokümanı (SOAP/WSDL). Sunucu SSL/TLS uyumsuzluğu nedeniyle alınamadı; adres: `uzak.konyasm.gov.tr:40014/KarMedIstemServices/Dökümanlar/`
- KarMed TM (Bildirim ve Proje Yönetim Sistemi) — ayrı bir ürün, `kardelenglobal.com` üzerinde
- e-Nabız SBYS Entegrasyon Kılavuzu (2017, Bakanlık standardı — Karmed'a özel değil)
- Karmed PACS / Radyoloji ve HSYS-MBYS eğitim videoları (YouTube, kardelenYazilim kanalı)

---

## 6. Karakteristik İş Akışı Örnekleri (kılavuzlardan)

### 6.1 Laboratuvar (LBYS) — barkod renk mantığı
Sistemin "mantığını" en iyi gösteren örnek:

| Renk | Durum |
|---|---|
| **Pembe** | Hekim istemi var, henüz kabul edilmedi |
| **Koyu mavi** | Barkod yazdırıldı, sonuç onaysız |
| **Yeşil** | Sonuç onaylandı |
| **Kırmızı** | Acil istem |
| **Sarı** | Cihazda çalışılıyor |

İş akışı zorunluluğu: **kan alma (barkod okutma) → numune kabul → cihaz entegrasyonu → teknisyen onayı → uzman onayı**. Bu zincirden biri atlanırsa sonuç üretilmiyor. Kısayollar: `F5` barkod/sonuç yazdır, `F6` sonuç onay, `F7` ön onay, `F8` tekrara gönder, `F4` toplu uzman onayı, `F10` toplu teknisyen onayı.

### 6.2 Ameliyathane
`F1` protokol no ile ara → `F2` ad/soyad/yatış tarihi ile ara → `F3` ameliyat dosyası aç → `F4` fotoğraf çek. İlaç sarf istemi Eczane modülüne düşer, eczane kabul eder ve karşılar (modüller arası talep-cevap akışı).

### 6.3 Eczane
Ürün kartına **SUT kodu** tanımlanır → stok girişi (giriş fişi) → servis istemleri karşılanır (`Order Tabela`) → hasta çıkışı / sarf / emanet / düzeltme / imha → **MKYS**'ye devir bildirimi. Minimum-maksimum stok seviyeleri ve raf planı tanımlı.

---

## 7. Neler Bulunamadı / Sınırlar

Dürüst değerlendirme:

1. **Resmî, tek parça "Karmed Kullanım Kılavuzu" PDF'i yok.** Dokümantasyon modül bazında ve hastane destek sunucularında dağınık.
2. **Firma sitesi SPA** — içerik JS ile yükleniyor, arama motorları indeksleyemiyor. Metinleri bundle'dan çıkarmak gerekti.
3. **Ekran görüntüleri yok** — HTML kılavuzlarda görseller ayrı klasörlerde ve çoğu 404/erişilemez durumda.
4. **Veritabanı şeması, API detayları** halka açık değil. Yalnızca LBYS web servis dokümanının varlığı doğrulandı (indirilemedi).
5. **Hasta Kayıt, Pol-Ser, Yatan Hasta, Faturalama** gibi en çok kullanılan modüllerin kılavuzu bulunamadı — muhtemelen yalnızca müşteri portallarında (kimlik doğrulamalı).
6. Firma iddiaları (%25 pay, 190 kurum, EMRAM Stage 7) **bağımsız kaynakla doğrulanamadı**.

---

## 8. Erişim Yol Haritası (daha fazlası için)

| İhtiyaç | Yol |
|---|---|
| Tam kullanıcı kılavuzu | Kurumun HBYS/Bilgi İşlem birimi |
| Teknik entegrasyon (web servis) | `uzak.konyasm.gov.tr:40014/KarMedIstemServices/` (kurum ağı) |
| Destek / eğitim | Kardelen Global destek hattı, `depo.kardelenyazilim.com` |
| Resmî eğitim | "KARMED Uzaktan Eğitim Modülü" (hastane içi ağdan) |
| Ürün satın alma | DMO e-katalog, KAR01 / 109903-K6246 |
| Videolu anlatım | YouTube: `kardelenYazilim` kanalı (PACS, HSYS-MBYS serisi) |

---

## 9. Sonuç

Karmed, **Türk kamu hastanelerine özgü mevzuat (SUT, MEDULA, MKYS, MHRS, e-Nabız) etrafında şekillenmiş, C4 Server merkezli, kalın istemci ağırlıklı bir HBYS**'dir. Web arayüzü sonradan eklenmiş bir katman; çekirdek iş mantığı hâlâ masaüstü modüllerinde ve merkezi C4 lisans/sürüm sunucusunda.

Güçlü tarafı: modül genişliği ve kamu mevzuatına derin uyum. Zayıf tarafı: dokümantasyonun dağınıklığı, modern web mimarisine geçişin kısmi olması ve merkezi C4 bağımlılığının tek hata noktası oluşturması.

Eğer amacınız **belirli bir modülü öğrenmek** ise, elimde indirilmiş olan Eczane / Ameliyathane / LBYS / TMYS / Bordro / İKYS kılavuzlarını adım adım açabilirim.
