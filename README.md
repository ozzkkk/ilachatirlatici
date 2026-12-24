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
- Fiili stok bitişinden 3 gün önce bildirim; uygulama açıkken düzenli kontrol
- Cihazda tutulan otomatik yedek geçmişi: her değişiklikte son 10 kopya, "Yedek geçmişi" ekranından geri yükleme
- Aynı tarayıcıda açık sekmeler arasında otomatik senkron (son yazan kazanır sorunu yok)
- PWA manifesti ve çevrimdışı uygulama kabuğu

## APK / paketleme notları
Uygulama, bir WebView kabuğuna (Capacitor, TWA/Bubblewrap vb.) olduğu gibi konabilir; ek adım gerekmez.

- **Depolama:** Veriler WebView'in `localStorage` alanında tutulur. Paketleme biçimine göre bu alan uygulamaya özeldir (Capacitor) ya da tarayıcıdaki site verisiyle ortaktır (TWA). Uygulama verisi temizlenirse hem ilaç listesi hem otomatik yedekler silinir; bu yüzden ara ara "Yedek indir" ile JSON dosyası almak tek gerçek güvencedir.
- **Yedek geçmişi:** Son 10 kopya cihazda saklanır (yaklaşık birkaç yüz KB). Depolama kotası dolarsa en eski kopyalar atılır.
- **Bildirimler:** Uygulama kapalıyken ilaç hatırlatması için tarayıcı bildirimi yetmez; Capacitor'da `@capacitor/local-notifications`, TWA'da ise sunucu tarafı Push gerekir. Mevcut sürüm yalnızca uygulama açıkken uyarı gösterir.
- **Bulut yok:** Supabase benzeri bir senkron kullanılmıyor; veri cihazdan çıkmaz. Cihaz değişiminde JSON yedeğini yeni cihazda "Yedekten geri yükle" ile açın.

## Sınırlamalar
- Veriler cihazın/tarayıcının yerel depolamasında tutulur; cihazlar arası senkronizasyon ve otomatik bulut yedeği yoktur.
- Otomatik yedek kopyaları yalnızca bu cihazda ve uygulamanın depolama alanında durur; uygulama verisi silinirse kopyalar da silinir.
- Uygulama kapalıyken tam zamanında bildirim için Push API ve sunucu tarafı zamanlama gerekir; bu statik GitHub Pages sürümünde etkin değildir.
- OCR kodu Tesseract.js **v5** çıktısına (`data.lines`, `data.words`) bağlıdır; `index.html` bu yüzden `5.1.1` sürümüne sabitlenmiştir. v6+ yalnızca `data.blocks` döndürdüğü için yükseltme `findMedicineAnchors` fonksiyonunun yeniden yazılmasını gerektirir.
- İlk OCR/PDF/Excel kullanımı için ilgili CDN kütüphanelerinin indirilmesi gerekir.
- OCR sonucu kaydedilmeden önce kullanıcı tarafından doğrulanmalıdır. Kesilmiş ilaç adları otomatik tamamlanmaz.
- Stok bitiş tarihi, girilen mevcut miktar ve günlük kullanım üzerinden yapılan tahmindir; tıbbi doz önerisi değildir.
- Stok düşümü günde bir kez uygulanır ve yalnızca uygulama açıldığında hesaplanır; uzun süre açılmazsa aradaki günler tek seferde düşülür.
