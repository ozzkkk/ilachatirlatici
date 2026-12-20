# İlaç Takip PWA

Türkçe ilaç listesi ekranlarından ilaç adı, reçete tarihi ve doz bitiş tarihini okuyup stok takibi yapmaya yönelik mobil PWA.

## Yayınlama
GitHub Pages için Settings → Pages bölümünde Deploy from a branch seçip \`main\` ve \`/(root)\` seçin.

## Özellikler
- Mobil uyumlu 10 kayıt/sayfa ilaç listesi; toplu seçim, silme ve arşiv
- Manuel ilaç ekleme/düzenleme
- PNG, JPG, WEBP görselleri ve panodan görüntü OCR
- Çok sayfalı PDF içe aktarma (PDF.js + Tesseract.js)
- XLSX, XLS ve CSV içe aktarma; Türkçe sütun başlıklarını eşleme
- OCR ve tablo sonuçlarını düzenleyip onaylama
- Mevcut stok ve günlük kullanımdan sabit stok başlangıç tarihine göre fiili bitiş tahmini
- Fiili stok bitişinden 3 gün önce bildirim; uygulama açıkken düzenli kontrol
- PWA manifesti ve çevrimdışı uygulama kabuğu

## Sınırlamalar
- Veriler cihazın/tarayıcının yerel depolamasında tutulur; cihazlar arası senkronizasyon ve otomatik bulut yedeği yoktur.
- Uygulama kapalıyken tam zamanında bildirim için Push API ve sunucu tarafı zamanlama gerekir; bu statik GitHub Pages sürümünde etkin değildir.
- İlk OCR/PDF/Excel kullanımı için ilgili CDN kütüphanelerinin indirilmesi gerekir.
- OCR sonucu kaydedilmeden önce kullanıcı tarafından doğrulanmalıdır. Kesilmiş ilaç adları otomatik tamamlanmaz.
- Stok bitiş tarihi, girilen mevcut miktar ve günlük kullanım üzerinden yapılan tahmindir; tıbbi doz önerisi değildir.
