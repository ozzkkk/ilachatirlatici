# İlaç Hatırlatıcı PWA

Türkçe reçete/ilaç listesi ekranlarından ilaç adı, reçete tarihi ve doz bitiş tarihini OCR ile okumayı amaçlayan ilk PWA sürümü.

## Yayınlama
GitHub Pages için Settings → Pages bölümünde Deploy from a branch seçip `main` ve `/(root)` seçin.

## İlk sürüm
- İlaç listesi ekranına yakın dikey liste görünümü
- Görsel yükleme ve pano görseli OCR
- Tesseract.js Türkçe + İngilizce tanıma
- OCR sonuçlarını düzenleme ve onaylama
- Elle ilaç ekleme/düzenleme
- Mevcut stok ve günlük kullanımdan fiili stok bitişi tahmini
- CSV dışa aktarma (Excel ile açılabilir)
- PWA manifesti ve temel çevrimdışı kabuk

## Sınırlamalar
- PDF dosyalarının doğrudan sayfa OCR'si henüz ekli değil; ilk aşamada PDF sayfasını PNG/JPG olarak dışa aktarıp yükleyin.
- OCR sonucu kaydedilmeden önce kullanıcı tarafından doğrulanmalıdır. Ekranda kesilmiş ilaç adları tahminle tamamlanmaz.
- Stok hesabı yalnızca girilen miktar ve günlük kullanım temelinde tahmindir; reçete/tedavi talimatı değildir.
- Bu sürümde bulut, hesap, Push API ve zamanlanmış arka plan bildirimi henüz etkin değildir.
- Tesseract dil verisi CDN'den indirilir; ilk OCR için internet bağlantısı gerekir.
