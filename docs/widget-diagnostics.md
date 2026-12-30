# Widget teşhis derlemesi — Samsung One UI ölçüm protokolü

Bu belge, **hata ayıklanabilir (debug) APK**'nın topladığı teşhis verisini nasıl okuyacağını,
gerçek cihazda hangi ölçümlerin yapılacağını ve sonuçların nasıl yorumlanacağını anlatır.

> **Durum:** Fiziksel cihaz testi **henüz yapılmadı**. Aşağıdaki tablo boş bir şablondur; bu
> depodaki hiçbir test/rapor cihaz ölçümü iddiası taşımaz. Ölçümler yalnızca senin cihazında,
> bu protokolle üretilir.

## 0. APK

| Alan | Değer |
|---|---|
| Sürüm | `2026.12.25.67` (debug, sabit debug anahtarıyla imzalı — teşhis bölümü + yerleşim + varsayılan yükseklik 200dp) |
| İndirme | https://github.com/ozzkkk/ilachatirlatici/releases/download/apk-2026.12.25.67/app-debug.apk (4 484 355 B) |
| Kurulum | APK'yı telefona indir → "Bilinmeyen kaynaklara izin ver" → kur. Aynı anahtarla imzalı olduğu için önceki sürümün **üzerine** kurulur. |
| Doğrulama | CI `Build Android APK` `52714739651` ✅ — 93 birim testi (0 başarısız) + `assembleDebug` + widget paket denetimi; `Validate` `52714745556` ✅. APK Releases'e yüklendi. Cihazda **çalıştırılmadı**. |

Samsung cihazda ölçüm yaparken bu derlemeyi kullan; teşhis yalnızca bu tür (debuggable) APK'da
çalışır. Play Store/sürüm derlemesinde hiçbir ölçüm kodu devreye girmez.

## 0.1 Uygulama içinden erişim (Android/data gizli olduğu için)

Android 11+ `Android/data/…` klasörünü dosya yöneticilerine kapatır; adb yoksa rapora erişim
mümkün değildi. Bu yüzden **Widget teşhis raporu** bölümü uygulamaya eklendi:

| Yol | Ne yapar |
|---|---|
| **Ayarlar → Widget teşhis raporu** | Bölüm yalnız hata ayıklanabilir (debug) APK'da görünür; sürüm APK'sında hiç çıkmaz |
| Sekmeler: `report.md` · `entries.jsonl` · `dumpsys.txt` | Dosyayı uygulama içinde, monospace ön izlemede gösterir (ilk 300 satır; boyut, tarih ve satır sayısı başlıkta) |
| **Metin olarak paylaş** | Android paylaşım menüsünü açar (WhatsApp, e-posta, ChatGPT…) — metin olarak; ilaç adı/dozu yok |
| **Üçünü birlikte paylaş** | Üç dosyayı tek metinde birleştirir (≈60 000 karakter sınırı) |
| **dumpsys.txt içe aktar** | Bilgisayarda üretilen dökümü telefondan seçip uygulamaya aktarır; yalnız bizim paketin blokları (±25 satır) saklanır, en fazla 200 KB |
| **dumpsys komutunu kopyala** | `adb shell dumpsys appwidget | grep -B2 -A 25 com.ozzkkk.ilactakip > dumpsys.txt` |

Önemli: uygulama `dumpsys` komutunu **kendisi çalıştıramaz** (sistem izni `android.permission.DUMP`
gerekir). `dumpsys.txt` yalnızca kullanıcının sağladığı dosyadan gelir; program tarafından
üretilmez.

Rapor henüz oluşmadıysa bölüm bunu **açıkça** yazar ("Teşhis raporu henüz oluşmadı…") ve ne
yapılacağını söyler: widget'ı ana ekrana ekle, bir kez yeniden boyutlandır, **Yenile**.

Gizlilik: bu bölüm yalnız üç teşhis dosyasını okur (beyaz liste); ilaç listesi, doz kayıtları ve
ayarlar **okunmaz**, paylaşılan metne eklenmez. `report.md`/`entries.jsonl` zaten yalnız
boyut/ölçü/bant ve cihaz bilgisi içerir.

## 1. Teşhis derlemesi ne toplar, ne toplamaz

| Toplanır | Kaynak |
|---|---|
| `OPTION_APPWIDGET_MIN/MAX_WIDTH/HEIGHT`, `OPTION_APPWIDGET_SIZES` | Launcher'ın `AppWidgetManager` üzerinden bildirdiği boyutlar (`dumpsys appwidget` ile aynı veri) |
| Politikamızın seçtiği boyut ve uygulanan plan (bant, saat/ad/etiket puntoları, boşluklar) | `WidgetSizePolicy` |
| **Ölçülen** çerçeve ve içerik yüksekliği | Aynı `RemoteViews` konak görünümde gerçekten `measure/layout` edilir (dp'ye çevrilir) |
| "Sıradaki İlaç" kartı, kart satırı ve tek kart kutusu yükseklikleri | Aynı ölçüm |
| Ortam: model, üretici, Android + One UI sürümü, yoğunluk, ekran dp, yazı ölçeği, yön | `Build`, `Configuration`, `getprop` |

**Toplanmaz (gizlilik):** ilaç adları, dozlar, sayılar, hatırlatma verileri, kullanıcı içeriği.
Rapor yalnızca boyut/ölçü/bant bilgisi içerir; "durum" alanı sadece `veri` / `boş` der.

**Değişmez:** Teşhis kodu gönderilen `RemoteViews`'e dokunmaz, yalnız **hata ayıklanabilir**
derlemede çalışır (`ApplicationInfo.FLAG_DEBUGGABLE`), hata durumunda sessizce durur. Release
derlemesinde hiçbir ek iş yapılmaz.

## 2. Dosyalar

```
/sdcard/Android/data/com.ozzkkk.ilactakip/files/widget-diagnostics/
    entries.jsonl   # ham kayıtlar (her satır bir JSON)
    report.md       # okunabilir tablo + cihaz bilgisi
```

Telefonda dosya yöneticisi bu klasörü **göstermez** (Android 11+ kısıtı). Erişim yolları:

1. **Uygulama içi:** Ayarlar → Widget teşhis raporu (görüntüle + metin olarak paylaş).
2. **Bilgisayar:** aşağıdaki `adb pull`.

```bash
adb pull /sdcard/Android/data/com.ozzkkk.ilactakip/files/widget-diagnostics/ ./olcum/
```

Canlı takip (her güncellemede tek satır):

```bash
adb logcat -s WidgetDiag
```

## 3. Ölçüm protokolü (cihazda)

Hazırlık:

```bash
adb shell getprop ro.product.model          # cihaz
adb shell getprop ro.build.version.release  # Android
adb shell getprop ro.build.version.oneui    # One UI (yoksa ro.build.version.sem)
adb shell wm size; adb shell wm density     # dp = px / (density/160)
adb shell settings get system font_scale
```

Her senaryo için sırayla:

1. **Varsayılan boyut:** widget'ı ana ekrana ekle, hiç dokunma → `adb logcat -s WidgetDiag` çıktısını ve
   `report.md`'yi kaydet.
2. **Dikeyde en küçük:** köşe tutamacından dikeyde sonuna kadar küçült → yeni kayıt düşer.
   `dumpsys appwidget` çıktısını da al (aşağıdaki komut).
3. **Bir satır büyüt:** dikeyde bir adım büyüt → iki kayıt arasındaki fark **hücre adımını** verir.
4. **Yatayda en geniş:** yatay tutamaçla büyüt; üç kutunun tek satırda kaldığını gözle doğrula.
5. **Yatay ekran:** cihazı yan çevir, widget'ı gözle ve kaydet.
6. **Yazı ölçeği 1.3:** Ayarlar → Ekran → Yazı tipi boyutu; 1–2. adımları tekrarla.
7. Izgarayı değiştir (Ayarlar → Ana ekran → Ana ekran ızgarası: 4×5 / 5×6 …) ve 1–3. adımları
   **her ızgarada** tekrarla.

Launcher tarafını (uygulama göremez) `dumpsys` ile al:

```bash
adb shell dumpsys appwidget | grep -B2 -A 25 "com.ozzkkk.ilactakip" > olcum/dumpsys-$TAG.txt
adb shell uiautomator dump /sdcard/ui.xml && adb pull /sdcard/ui.xml olcum/ui-$TAG.xml
adb exec-out screencap -p > olcum/ekran-$TAG.png
```

`uiautomator` XML'i, widget'ın ekranda kapladığı **gerçek piksel** sınırlarını (`bounds`) verir; bu,
`report.md`'deki dp değerlerini iki bağımsız kaynakla karşılaştırmanı sağlar. İçerik metinleri
(`SIRADAKİ İLAÇ`, `ALINDI`, `BEKLİYOR`, `ALINMADI`) da aynı dosyada görünür → kırpılma/eksik
görünüm kontrolü.

## 4. Ölçüm tablosu (şablon — doldurulacak)

| Senaryo | Cihaz / Android | Launcher | Izgara (satır) | Başlangıç boyutu (dp / satır×sütun) | Dikeyde en küçük (dp / satır×sütun) | Dikeyde +1 satır (dp) | Yatayda en geniş (dp / sütun) | Hücre adımı (dp) | İçerik sığıyor mu? | Taşma/kırpılma/boşluk | Kaynak |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Varsayılan | | One UI Home | | | — | — | — | — | | | cihaz |
| Dikeyde en küçük | | One UI Home | | | | — | — | — | | | cihaz |
| Dikeyde +1 satır | | One UI Home | | | — | | — | | | | cihaz |
| Yatayda en geniş | | One UI Home | | | — | — | | — | | | cihaz |
| Yatay ekran | | One UI Home | | | — | — | — | — | | | cihaz |
| Yazı ölçeği 1.3 | | One UI Home | | | | — | — | — | | | cihaz |

**Kaynak** sütunu her satırda zorunlu: `cihaz` / `emülatör` / `teorik`. Ölçülmeyen hücre boş kalır —
tahmini değer yazılmaz.

## 4.1 Yerleşim (Tur 54 + Tur 55)

**Tur 54:** `widgetCards` satırındaki `android:layout_weight="1"` kaldırıldı. Ağırlıklı satır, artan
dikey alanın yarısını **iki satırın arasına** koyuyordu (180 × 220dp'de ≈ 45dp).
**Tur 55:** köke `android:gravity="center_vertical"` eklendi → görünür içerik grubu (üst bölüm +
kart satırı) dikey eksende ortalanır; artan alan **üst ve alt kenara eşit** dağılır.

| Öğe | Durum |
|---|---|
| İçerik grubu | `widgetRoot` içinde dikeyde **ortalı** (üst/alt eşit pay) |
| Üç durum kartı | Üst bölümün **ROW_GAP_DP = 5dp** altında, tek satır, eşit genişlik, `wrap_content` |
| Boş durum | Bozulmadı: `widgetSubtitle` görünürken `0dp + layout_weight="1"` ile tüm alanı kaplar → ortalama kayması olmaz |
| Varsayılan yükseklik | **Tur 57:** `minHeight` 220dp → **200dp** (`DEFAULT_HEIGHT_DP` ile birlikte). Ölçülen ızgarada (hücre ≈113dp) AOSP `getSpan`: 220dp → 3 satır, 200dp → 2 satır |
| Değişmeyenler | `minResizeHeight 150`, `minWidth 180`, `minResizeWidth 178`, `targetCell` 3 × 2, `resizeMode`, bantlar, renkler, puntolar (22sp/10sp), yatay 8dp boşluk |
| Not | İçerik çerçeveden büyükse (beklenmez: 123–137dp gereksinim, en küçük çerçeve 150dp) kırpma simetrik olur |

Teşhis raporunda bu değişiklik `kartSatiriDp` alanını etkiler: satır artık esneyip kartları
ortalamıyor, **doğal yüksekliğini** gösteriyor. `olculenIcerikDp` formülü aynıdır.

## 5. Sonuçları yorumlama

`report.md`'deki sütunlar:

| Sütun | Anlamı |
|---|---|
| bildirilen alt/üst sınır | Launcher'ın `OPTION_APPWIDGET_MIN/MAX_*` değerleri (dp) |
| politika boyutu | `WidgetSizePolicy.sizeFromOptions()` sonucu (bizim kullandığımız boyut) |
| ölçülen çerçeve | Seçilen boyutta **gerçekten ölçülen** genişlik × yükseklik (dp) |
| ölçülen içerik | İçeriğin (üst satır + kart satırı) ölçülen toplam yüksekliği (dp) |
| sığıyor / pay | İçerik çerçeveye sığıyor mu, ne kadar boşluk kalıyor |
| satır tahmini | **VARSAYIM**: `ceil(yükseklik / hücre)` — hücre değerleri 105/115/130/140/160/175dp varsayımıdır, ölçüm değildir |

Karar kuralları:

| Gözlem | Karar |
|---|---|
| En küçük boyutta ölçülen çerçeve ≈ 2 × (ölçülen hücre adımı) | `minResizeHeight = 150dp` cihazda **doğrulandı**, değişiklik gerekmez |
| En küçük boyutta ≈ 1 × hücre adımı | 1 satıra inilebiliyor → `minResizeHeight` hücre adımı + pay olacak şekilde artırılır (veya `resizeMode` dikey kapatılır) |
| Başlangıç ≈ 3 × hücre adımı | `minHeight = 220dp` fazla → 2 satır penceresine (`[hücre+1, 2×hücre]`) çekilir (**Tur 57'de 200dp yapıldı**; yeni ölçümle doğrulanacak) |
| `sığıyor = TAŞMA` | Punto/boşluk veya içerik yüksekliği (`requiredHeightDp`) gözden geçirilir |
| Yatay ekranda tam yükseklik | Kabul edilir veya `maxResizeHeight` ile sınırlanır (dikey büyüme sınırlanır) |

Hücre matematiği, `minHeight`/`minResizeHeight`/`gravity` çözümlemesi ve **tek öneri + doğrulama testi** için: [widget-size-diagnosis.md](widget-size-diagnosis.md) (Tur 56, kod değişikliği yok).

## 6. Testlerin durumu

- `WidgetDiagnosticsFormatTest` (JVM): rapor biçimlendirmesi, `sığıyor/pay` hesabı, JSON kaçışı.
  **Cihaz davranışını kanıtlamaz.**
- `test/widget-diagnostics.test.cjs` (statik): teşhis kodunun widget davranışını değiştirmediğini,
  gizli veri toplamadığını, yalnız debug'da çalıştığını doğrular. **Cihaz davranışını kanıtlamaz.**
- Hücre yükseklikleri hiçbir testte ölçüm olarak kullanılmaz; yalnız varsayım olarak ve öyle
  etiketlenerek raporlanır.
- `test/widget-diagnostics-ui.test.cjs` (statik): erişim bölümünün varlığını, yalnız debug'da
  göründüğünü, ilaç verisine dokunmadığını ve widget politikasının değişmediğini doğrular.
- `WidgetDiagnosticsFilesTest` (JVM, 13 test): beyaz liste, ön izleme satır sınırı, `dumpsys`
  filtresi, paylaşım metni sınırı. **Cihaz davranışını kanıtlamaz.**
