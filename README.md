# İlaç Takip PWA

Türkçe ilaç listesi ekranlarından ilaç adı, reçete tarihi ve doz bitiş tarihini okuyup stok takibi yapmaya yönelik mobil PWA.

## Yayınlama
GitHub Pages için Settings → Pages bölümünde "Deploy from a branch" seçip `main` ve `/(root)` seçin.

Build adımı ve çalışma zamanı bağımlılığı yoktur; depo kökü olduğu gibi yayınlanabilir. Manifest yolları göreli olduğu için uygulama alt dizin dışında (özel alan adı, Netlify vb.) da çalışır.

## Sürüm yükseltme
Sürüm numarası tek kaynaktan yönetilir: `version.json`. Uygulama sürümü hem `app.js`/`styles.css`/`manifest.webmanifest` isteklerindeki `?v=` parametresine hem de service worker cache adına buradan yayılır.

```bash
node tools/set-version.mjs 2026.12.25.1   # sürümü tüm dosyalara yaz
node tools/set-version.mjs --check        # kayma var mı doğrula (CI bunu çalıştırır)
```

`app.js` içindeki `APP_BUILD` aynı sürümü taşır ve service worker'ı `./sw.js?v=<sürüm>` olarak kaydeder; cache adı (`ilac-takip-shell-<sürüm>`) elle yazılmaz.

## Test
```bash
npm install --no-save jsdom@26
node test/stock.test.cjs     # günlük stok düşümü (tekrar etmez, kaçırılan günleri sayar)
node test/device.test.cjs    # cihazdaki yedek geçmişi, sekmeler arası senkron, bildirim diyaloğu
node test/native.test.cjs    # Capacitor yerel bildirim köprüsü (APK)
node test/settings.test.cjs  # bildirim ayarları + toolbar etiketleri
node test/images.test.cjs    # webden ilaç görseli, uzun ad, punto ayarı
node test/prospektus.test.cjs # prospektüs okuyucusu (özet, önbellek, hata, PDF eklentisi)
```

Testler gerçek `index.html` + `app.js` dosyalarını jsdom içinde çalıştırır, sahte bir "şimdi" verir ve `<dialog>` metotlarını taklit eder. Depoda build adımı ve çalışma zamanı bağımlılığı yoktur; jsdom yalnızca geliştirme/test içindir.

## Özellikler
- Mobil uyumlu 10 kayıt/sayfa ilaç listesi; toplu seçim, silme ve arşiv
- Manuel ilaç ekleme/düzenleme
- PNG, JPG, WEBP görselleri ve panodan görüntü OCR
- Çok sayfalı PDF içe aktarma (PDF.js + Tesseract.js)
- XLSX, XLS ve CSV içe aktarma; Türkçe sütun başlıklarını eşleme
- OCR ve tablo sonuçlarını düzenleyip onaylama
- Mevcut stok ve günlük kullanımdan sabit stok başlangıç tarihine göre fiili bitiş tahmini
- İlaç görseli: ilaç adı Wikipedia'da aranır, sayfa görseli ilaç adının sağında gösterilir (kapatılabilir, sonuçlar cihazda önbelleklenir)
- Prospektüs okuyucusu: satır genişletilip "Prospektüs" düğmesine basılınca açılır pencerede Wikipedia özeti okunur; resmî kullanma talimatı PDF'i cihaza eklenirse PDF.js ile sayfa sayfa görüntülenir
- Uzun ilaç adları: satırda sarmalanır, satır genişletildiğinde "İlaç adı (tam)" alanında tam metin görünür
- Ayarlar: punto (Küçük/Normal/Büyük/Çok büyük), bildirim ayarları: aç/kapat, kaç gün önce (0–30), hangi tarihe göre (mevcut doz bitişi / doz bitiş tarihi / ikisi), ses ve titreşim, test bildirimi
- Seçilen tarihten ayarlanan gün kadar önce bildirim; uygulama açıkken düzenli kontrol, APK'da kapalıyken yerel bildirim
- Cihazda tutulan otomatik yedek geçmişi: her değişiklikte son 10 kopya, "Yedek geçmişi" ekranından geri yükleme
- Aynı tarayıcıda açık sekmeler arasında otomatik senkron (son yazan kazanır sorunu yok)
- PWA manifesti ve çevrimdışı uygulama kabuğu

## APK (Capacitor + Android)
Depo hem GitHub Pages PWA'sı hem de Capacitor Android kabuğu olarak kullanılabilir. Web kökü (`index.html`, `app.js`, ...) kaynak olarak kalır; `scripts/build-web.mjs` bunları `www/` klasörüne kopyalar, Capacitor de `android/app/src/main/assets/public` içine aktarır. `www/` ve Android build çıktıları `.gitignore` içindedir.

```bash
npm install
npm run sync          # www/ üret + Android projesine kopyala
npm run android:open  # Android Studio ile aç
npm run android:build # komut satırından debug APK (android/app/build/outputs/apk/debug/)
```

Gereksinimler: Node 22+, JDK 17/21 ve Android SDK (Android Studio ile birlikte gelir).

- **Paket adı / ad:** `com.ozzkkk.ilactakip`, "İlaç Takip" (`capacitor.config.json`).
- **İmzalama:** Play Store veya cihaza kalıcı kurulum için kendi keystore'unuzla release APK/AAB alın (`*.jks`/`*.keystore` `.gitignore` içinde). Debug APK yalnızca test içindir.
- **Bildirimler:** APK içinde tarayıcı bildirimi yerine `@capacitor/local-notifications` kullanılır. Menüdeki **Bildirim ayarları** ekranındaki seçimlere göre (kaç gün önce, hangi tarih, ses) her ilaç için **09:00**'da cihazda zamanlanmış bildirim kurulur; liste/ayar değişince eski bildirimler iptal edilip yeniden kurulur. Cihaz yeniden başlatıldığında eklentinin `BOOT_COMPLETED` alıcısı zamanlamayı geri yükler. "Test bildirimi" düğmesi izni ve sesi cihazda doğrular.
- **Bildirim tonu:** Tarayıcıda ses/titreşim işletim sistemi tarafından yönetilir (özel ton seçilemez). APK'da "ses kapalı" seçeneği `silent` olarak uygulanır; özel bir ton dosyası istiyorsanız `android/app/src/main/res/raw/` altına ses ekleyip `sound` alanını o dosya adıyla göndermek gerekir.
- **Android izinleri:** `POST_NOTIFICATIONS` (Android 13+ izin diyaloğu), `SCHEDULE_EXACT_ALARM` (tam zamanlı uyarı; kullanıcı cihaz ayarlarından kapatabilir), `RECEIVE_BOOT_COMPLETED`, `VIBRATE`.
- **Gizlilik:** `android:allowBackup="false"` — ilaç verisi Android yedeğine/Drive'a çıkmaz, cihazda kalır. Uygulama verisi silinirse otomatik yedek geçmişi de silinir; kalıcı yedek için "Yedek indir" JSON'unu kullanın.
- **Web davranışı:** Tarayıcıda çalışırken bu köprü devre dışıdır; in-app uyarı paneli ve (izin verilirse) Web Notification aynen kullanılır.
- **CI:** `.github/workflows/android.yml` elle tetiklendiğinde debug APK üretip artifact olarak yükler (imzalama anahtarı gerekmez).

## Sınırlamalar
- Veriler cihazın/tarayıcının yerel depolamasında tutulur; cihazlar arası senkronizasyon ve otomatik bulut yedeği yoktur.
- Otomatik yedek kopyaları yalnızca bu cihazda ve uygulamanın depolama alanında durur; uygulama verisi silinirse kopyalar da silinir.
- Uygulama kapalıyken tam zamanında bildirim için Push API ve sunucu tarafı zamanlama gerekir; bu statik GitHub Pages sürümünde etkin değildir.
- OCR kodu Tesseract.js **v5** çıktısına (`data.lines`, `data.words`) bağlıdır; `index.html` bu yüzden `5.1.1` sürümüne sabitlenmiştir. v6+ yalnızca `data.blocks` döndürdüğü için yükseltme `findMedicineAnchors` fonksiyonunun yeniden yazılmasını gerektirir.
- İlaç görseli Wikipedia API'sinden alınır: yalnızca ilaç adı (marka adları etken maddeye çevrilerek) sorgulanır, görsel URL'leri ve sonuçsuz aramalar cihazda önbelleklenir (görsel 30 gün, sonuçsuz 7 gün). Ayarlardan kapatılabilir; kapalıyken hiçbir ağ isteği yapılmaz. Her ilaç için görsel bulunamayabilir.
- **Prospektüs:** Resmî kullanma talimatları (TİTCK PDF'leri) tarayıcıdan doğrudan çekilemez (CORS); bu yüzden okuyucu (a) Wikipedia özetini gösterir — resmî talimat yerine geçmez, bilgilendirme amaçlıdır — ve (b) "Resmî kaynakta ara" düğmesiyle arama sayfasını açar. Resmî PDF'i cihaza indirip "PDF ekle" ile eklerseniz okuyucu onu çevrimdışı gösterir (IndexedDB, ilaç başına 25 MB sınırı; uygulama verisi silinince PDF de silinir).
- İlk OCR/PDF/Excel kullanımı için ilgili CDN kütüphanelerinin indirilmesi gerekir.
- OCR sonucu kaydedilmeden önce kullanıcı tarafından doğrulanmalıdır. Kesilmiş ilaç adları otomatik tamamlanmaz.
- Stok bitiş tarihi, girilen mevcut miktar ve günlük kullanım üzerinden yapılan tahmindir; tıbbi doz önerisi değildir.
- Stok düşümü günde bir kez uygulanır ve yalnızca uygulama açıldığında hesaplanır; uzun süre açılmazsa aradaki günler tek seferde düşülür.
