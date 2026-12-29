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
npm install
node test/stock.test.cjs     # günlük stok düşümü (tekrar etmez, kaçırılan günleri sayar)
node test/device.test.cjs    # cihazdaki yedek geçmişi, sekmeler arası senkron, bildirim diyaloğu
node test/native.test.cjs    # Capacitor yerel bildirim köprüsü (APK)
node test/settings.test.cjs  # bildirim ayarları + toolbar etiketleri
node test/reminder.test.cjs  # hatırlatıcılar: saatlik/günlük/haftalık/aylık, alarm, 4 erteleme sınırı, üst uyarı
node test/alarm-native.test.cjs # tam ekran alarm köprüsü (Kotlin): planlama, alarm penceresi kararları
node test/menu.test.cjs     # menü yerleşimi: üst çubuk, çekmece, sırala çubuğu, seçim çubuğu, + menüsü, iletişim
node test/history.test.cjs   # kalan gün rozeti, uyum/geçmiş ekranı, bugünün dozları, CSV dışa aktarma
node test/theme.test.cjs     # tema (sistem/açık/koyu), Bugün kartı, kaydır-sil + geri al, kilit/biyometri
node test/structure.test.cjs # yapı + erişilebilirlik + çevrimdışı sözleşmesi (tarayıcısız "e2e")
node test/today-stats.test.cjs # Bugün kartı: dokunulabilir sayaçlar + panel; PDF metin katmanı
node test/snooze-take.test.cjs # ertelenen dozun görünürlüğü, listeden "Aldım", geçmiş kartları ve renk kuralı
node test/android-lockscreen-update.test.cjs # kilit ekranı alarmı + sabit APK imzası (güncelleme kurulabilirliği)
```

Testler gerçek `index.html` + `app.js` dosyalarını jsdom içinde çalıştırır, sahte bir "şimdi" verir ve `<dialog>` metotlarını taklit eder. PDF testleri üretilen dosyayı **pdf.js** ile açıp metni geri okur (Türkçe karakterler dahil), böylece "seçilebilir/aranabilir PDF" garantisi her koşuda doğrulanır. `structure.test.cjs` gerçek tarayıcı olmadan ölçülebilen sözleşmeleri denetler: benzersiz kimlikler, `aria-*` etiketleri, düğme `type` değerleri, CSS süzdeme dengesi, odak halkası, hareket azaltma, kırılım noktaları, sekme sırası ve servis çalışanının önbelleğine aldığı dosyaların diskte varlığı. 

## Özellikler
- Mobil uyumlu 10 kayıt/sayfa ilaç listesi; satır seçilince üstte çıkan **seçim çubuğu** ile toplu **Arşivle** / **Sil** / **Vazgeç**
- Manuel ilaç ekleme/düzenleme
- PDF (metin katmanı) ve Excel/CSV dosyalarından ilaç listesi
- Çok sayfalı PDF içe aktarma (PDF.js metin katmanı; OCR/görsel tanıma yoktur)
- XLSX, XLS ve CSV içe aktarma; Türkçe sütun başlıklarını eşleme
- İçe aktarılan kayıtları düzenleyip onaylama
- Mevcut stok ve günlük kullanımdan sabit stok başlangıç tarihine göre fiili bitiş tahmini
- Uzun ilaç adları satırda sarmalanır; **Günlük Kullanım Miktarı** satırda "Mevcut İlaç Miktarı"nın hemen altında görünür. Satır genişletildiğinde yalnızca işlem düğmeleri (Düzenle / Sil) açılır — 
- **Üst çubuk:** en solda **☰ menü** düğmesi, ortada **logo + "İlaç Takip"**, en sağda **sürüm numarası** (`version.json`).
- **Kalan gün rozeti:** her satırda ilacın bitişine kalan gün, **“6 günlük kaldı”** biçiminde yazılır (tek/çoğul ayrımı yok: 1 günlük, 22 günlük; bugünse “Bugün bitiyor”). Renkler: 0–3 gün kırmızı “acil”, 4–7 turuncu, 8–14 sarı, sonrası yeşil; geçmişse “Süresi geçti”. Kompakt görünümdeki gün halkası da “günlük” yazar.
- **Bildirim eylemleri (APK):** hatırlatıcı bildirimlerinde **Aldım** ve **15 dk ertele** düğmeleri bulunur; uygulamayı açmadan doz kaydedilir veya ertelenir (tam ekran alarmı etkin cihazlarda bu bildirimler çalmaz, kararlar alarm ekranından verilir). Web/PWA'da `#history` bağlantısı geçmiş ekranını açar; geçmişteki her doz için **Aldım / Atladım / Ertele** düğmeleri vardır.
- **Stok akışı:** “Aldım” işaretlenen her doz stoktan **anında** düşer (aynı doz iki kez sayılmaz, “Atladım”a çevrilirse stoğa geri eklenir). Günlük otomatik düşüm artık yalnızca o gün **işaretlenmemiş** dozları sayar, çift düşüm olmaz. **Düşüm zamanı:** gün sonu (23:59) yerine her ilacın **ilk hatırlatıcı saati**; hatırlatıcısı olmayan ilaçlar için **Ayarlar → Stok düşümü → Belirli saat** (varsayılan 09:00). Mod “Belirli saat” yapılırsa tüm ilaçlar aynı saatte düşer. Satırı genişletince **＋ Stok ekle** (varsayılan 30 günlük miktar, düzenlenebilir) ve **−1 doz** düğmeleri vardır. Stoğu 0’a düşen ilaçlar için uyarı panelinde “bitti (stok 0)” satırı çıkar.
- **Kullanım geçmişi (çekmece → 📊 Kullanım geçmişi) — Tur 36’da kart düzeni:** son 7/30 günün ve **geçen haftanın** uyum yüzdesi (alınan / (alınan + kaçırılan)), **ilaç bazında uyum listesi** (doz sayısı + %), **5 haftalık takvim ısı haritası**, bugünün dozları için tek dokunuşla **Aldım / Atladım** ve son 60 doz kaydının listesi. Üç bölüm de **kart** olarak çizilir (bugünün dozları · ilaç bazında uyum · son kayıtlar) ve **kendi içinde kaymaz** — tüm satırlar görünür, kaydırma yalnız sayfanın kendisinde olur (Tur 37); ilaç bazında uyum artık aynı ilaca bağlı tüm hatırlatıcıları tek satırda toplar. Bugünün dozlarındaki **Aldım** düğmesinin rengi dozun durumunu anlatır: **alındıysa yeşil**, **vakti geçtiği hâlde alınmadıysa kırmızı**, **vakti gelmediyse beyaz** (yeşile dönmez). Kayıtlar cihazda (`ilac-takip-reminder-log-v1`) tutulur.
- **Doz notu ve sebep:** geçmişte bugünün her dozunda **Not** düğmesi; sebep (Unuttum · Yan etki · Tok/aç değildim · İlaç bitti · Doktor durdurdu · Diğer) ve 140 karakterlik not eklenir. Notlar ayrı depoda (`ilac-takip-dose-notes-v1`) tutulur, doz durumunu değiştirmez; kayıt listesinde, CSV’de ve doktor raporunda (“Atlanan doz sebepleri”) görünür.
- **Elle doz kaydı:** geçmiş ekranı → **＋ Doz kaydı**; ilaç + tarih/saat + durum (Alındı/Atlandı) + not. Ekstra dozlar stoktan düşer, listede “(elle eklendi)” etiketiyle görünür ve uyum yüzdesini bozmaz.
- **Saat dilimi:** uygulama açıldığında/görünür olduğunda saat dilimi değişmişse (seyahat) hatırlatıcılar yeni saate göre yeniden planlanır ve durum çubuğunda bilgi verilir.
- **CSV dışa aktarma:** çekmeceden **CSV olarak dışa aktar** (ilaç listesi) ve geçmiş ekranından **Geçmişi CSV indir** (`Tarih;Saat;İlaç;Durum;Sebep;Not`). Türkçe Excel için UTF-8 BOM + `;` ayırıcı kullanılır.
- **Bugün kartı:** listenin üstünde kendi temamızla çizilmiş kart — solda **Bugün** başlığı ve **Geçmiş ›** bağlantısı, ortada **Sıradaki ilaç** + saat (34 px) + ilaç adı, sağda saat/kapsül çizimi, altta üç eşit sayaç: **Alındı · Bekliyor · Alınmadı**. Bekleyen doz kalmadıysa büyük alan **Tamam** yazar; bugün planlı doz yoksa veya arşiv görünümündeyse kart gizlenir. (Tur 26'da durum filtresi çipleri kaldırıldı; liste her zaman tüm aktif ilaçları gösterir.)
- **Kaydırarak sil + geri al:** bir satırı sola kaydırınca (72 px) ilaç silinir; 8 saniye boyunca alttaki **Geri al** şeridi geri getirir. Toplu silme de geri alınabilir.
- **Uygulama kilidi (PIN):** Ayarlar → **Uygulama kilidi** + **PIN belirle / değiştir** (4–6 hane). PIN düz metin saklanmaz (cihaz içi özet). Açılışta ve ekran **kilit süresi** (varsayılan 5 dk, 0–60) boyunca kapalı kaldıysa tam ekran kilit sorulur; “PIN’i sıfırla” kilidi kapatır (ilaç kayıtları silinmez).
- **Biyometrik kilit (parmak izi / yüz):** Ayarlar → **Parmak izi / yüz ile aç**; kilit kapatılınca (veya PIN sıfırlanınca) kayıtlı biyometri kimliği otomatik silinir; cihazın platform doğrulayıcısı WebAuthn ile kaydedilir (kimlik yalnız cihazda, `ilac-takip-settings-v1` içinde). Kilit ekranında **Parmak izi / yüz ile aç** düğmesi çıkar; doğrulama başarısız olursa **PIN her zaman yedek yoldur**. HTTPS (Pages/APK) gerekir; desteklenmeyen cihazda düğme kapalıdır ve durum metni nedeni açıklar. **Biyometriyi kaldır** ile tek dokunuşta silinir.
- **Haftalık uyum özeti bildirimi (APK):** her **pazartesi 09:00**'da "Geçen hafta 5/7 doz alındı (%71)" türünde zamanlanmış yerel bildirim; uygulama kapalıyken de gelir (`allowWhileIdle`, haftalık tekrar). Ayarlardan **Pazartesi haftalık uyum özeti bildirimi** kapatılabilir; metin geçen haftanın gerçek doz kayıtlarından üretilir, kayıt yoksa nazik bir hatırlatma gönderilir.
- **Çevrimdışı dayanıklılık:** PDF/Excel kütüphaneleri (jsDelivr, cdnjs) servis çalışanında ayrı önbellekte tutulur (`ilac-takip-cdn-v1`), ilk indirmeden sonra önbellekten sunulur ve arka planda tazelenir.
- **Tema:** Ayarlar → **Tema: Sistem / Açık / Koyu**. “Sistem” işletim sistemi tercihini izler (`prefers-color-scheme`), tema seçimi cihazda saklanır ve tarayıcı çubuğu rengi (`theme-color`) temaya göre güncellenir.
-  yalnızca adın kendisini gösterir ("İlaç Adı" etiketi kaldırıldı, erişilebilir ad `aria-label` olarak durur), altında beş bilgi satırı.
- **Üst çubuk:** **solda ☰ menü ve 🏠 ana ekran** düğmeleri (**46 × 46 px**, simge 24-25 px; üst çubuk 64 px), **ortada logo + “İlaç Takip”** (logo **26 px** ve adın solunda; sağdaki denge boşluğu düğmelerin genişliği kadar olduğu için ad gerçekten ortalanır); sürüm numarası üst çubukta gösterilmez (çekmecede ve İletişim sayfasında var). Adın sağındaki en uçta **canlı saat** (`#topbarClock`, `HH:MM`) durur: mutlak konumda olduğu için adın ortalamasını bozmaz, `tabular-nums` ile rakamlar zıplamaz, yazı boyutu ayarıyla ölçeklenir (15 px → dar ekranda 13.5 px), koyu temada açık gri; saniyede bir kontrol edilir ama yalnız dakika değişince yazılır, sekmeden dönüşte tazelenir, `pointer-events:none` olduğu için dokunma hedefi değildir. Üst çubuk **sabittir** (`position:fixed`): menü sayfaları açıkken de ☰ ve 🏠 görünür/kullanılabilir kalır — 🏠 açık sayfayı kapatıp listeye döner. Altındaki **arama · sıralama** satırı yapışkan değildir (listeyle kayar); satır ekrana sığmazsa arama/sıralama alt satıra iner, sayfa yatayda kaymaz ve dokunma halkası (tap highlight) kapalıdır.
- **Arama ve sıralama:** üst çubukta değil, listenin üstündeki **`#searchRow`** satırında; arama boşluğu doldurur, **sıralama sağda sabit** durur. Sıralama kutusu taşmasın diye etiketler kısadır: **Mevcut bitiş · Reçete · Planlanan · Eklenme** (tam açıklama `title`'da).
- **Menü düğmesi (☰):** üst çubuğun **solunda, 🏠 ana ekran düğmesinin solunda**; içerik alanında yalnızca arama ve sıralama kalır. (Tur 26: durum filtresi satırı tamamen kaldırıldı — DOM, `app.js` mantığı, `localStorage` tercihi ve CSS.)

- **Boş liste:** hiç ilaç yokken arama satırı ve "tümünü seç" çubuğu gizlenir; ekranda üst çubuk, varsa bugün kartı, **İlk ilacını ekle** kartı ve ＋ düğmesi kalır. Boş `#status` paragrafı yer kaplamaz (`.status:empty{display:none}`), böylece "İlaçlarınızı ekleyerek takibe başlayın." ile "Henüz ilaç kaydı yok." üst üste görünmez.
- **Tik satırı (tümünü seç):** **varsayılan olarak gizli** — hiçbir ilaç seçili değilken ne şerit ne de kutu görünür, ilk satır tikine dokununca kendiliğinden çıkar (Vazgeç ile yine gizlenir). Uyarı bandının değil, **ilaç satırlarının hemen üstünde** ince bir şerit; solda **tümünü seç** kutusu — satırlardaki seçim kutularıyla **aynı sütunda** (18 px, 17 px kutu, sıfır kenar boşluğu), **seçim yapılınca onun hemen sağında Arşivle · Sil · Vazgeç** düğmeleri ve “n seçili”. Arama, ilaç adına göre süzer (Türkçe karakterden bağımsız) ve PDF dışa aktarmayı da etkiler. Etiket yazıları ("Sırala", "İlaç Listesi") yok; çubuk yapışkan değildir, listenin ilk satırıyla aynı sol boşluğu kullanır. Açılışta **Mevcut doz bitiş tarihi** (en yakın önce) sıralanır; diğer seçenekler Reçete tarihi · Doz bitiş tarihi · Eklenme sırası.
- **PDF dışa aktarma (metin tabanlı):** çekmecedeki **PDF olarak dışa aktar** ile o anki liste (ilaç adı, reçete tarihi, doz bitişi, mevcut doz bitişi, miktar, günlük kullanım) A4 sayfalara **gerçek metin** olarak yazılır (`ilac-listesi-GG.AA.YYYY.pdf`). Sayfalar JPEG değil, gömülü Türkçe TTF (`assets/fonts/DejaVuSans-TR.ttf`, alt küme ~39 KB, `Identity-H` kodlaması + `ToUnicode`) ile çizilir; bu yüzden PDF'te metin **seçilebilir, aranabilir ve kopyalanabilir**, dosya küçük ve yazdırınca nettir. Doz kaydı varsa sona **Uyum Raporu** sayfası eklenir (son 30/7 günün alınan-kaçırılan dozları ve uyum yüzdesi + ilaç bazında beklenen/alınan/kaçırılan/% tablosu, atlanan doz sebepleri); bu durumda dosya adı `ilac-raporu-GG.AA.YYYY.pdf` olur. Aynı rapor geçmiş ekranındaki **Doktor raporu (PDF)** düğmesinden de üretilir. PDF tarayıcıda, harici kütüphane olmadan üretilir; yazı tipi servis çalışanı önbelleğinde olduğu için çevrimdışı da çalışır.
- **Menü çekmecesi** (☰ ile soldan açılır, sırasıyla): **🔔 Hatırlatıcı** · **Ayarlar** · **Yedek indir** · **Yedekten geri yükle** · **Yedek geçmişi** · **Arşivle / Geri al** (`Arşivle` seçime göre etiket değiştirir) · **Arşiv (n)** · **İletişim**. Çekmecede **Sil yoktur**; silme satır içinden ve seçim çubuğundan yapılır.
- **Sağ alttaki ＋ düğmesi** üç yolu açar: **Manuel** · **PDF** · **Hatırlatıcı** (Tur 35’te OCR/görsel ve karekod kaldırıldı). Seçenekler düğmenin soluna doğru, **sol kenarları en üstteki seçenekle (Hatırlatıcı) hizalı** bir sütun halinde, aralarında **eşit boşluk** kalarak ve sırayla gecikmeli bir animasyonla yayılır (üst üste binme olmaz); menü kutusu ve arka planı şeffaftır, her seçenek kendi hap biçimli düğmesiyle yüzer (küçük ekranda yarıçap otomatik daralır, taşma olmaz).
- **İletişim:** e-posta bağlantısı kaldırıldı; İletişim sayfasındaki birincil düğme **GitHub'da sorun bildir** (`https://github.com/ozzkkk/ilachatirlatici/issues/new`), yanında **Gizlilik politikası** durur. Mağaza/Play iletişim adresi `oelver@hotmail.com` olarak kalır (Play zorunlu tutuyor).
- **Satır işlemleri:** satır genişletilince düğmeler tek sırada ve şu sırada durur: **Düzenle → ＋ Stok ekle → −1 doz → Sil** (arşiv görünümünde son düğme **Arşivden çıkar**). Dördü aynı yükseklik/puntoda; dar ekranda sarar. Görsel kontrol: `design/row-actions-preview.html`.
- **Başlık puntosu:** üst çubuktaki **İlaç Takip** adı ile listedeki ilaç adları aynı değişkenden (`--list-title-size`) beslenir — telefonda 20 px, masaüstünde 26 px, kompakt görünümde 18 px, hepsi **Yazı boyutu** ayarıyla birlikte ölçeklenir. Görsel kontrol: `design/title-size-preview.html`.
- **Menü çekmecesi (☰):** düz metin listesi yerine bölümlü düzen — **Kısayollar** (Hatırlatıcı · Kullanım geçmişi · Ayarlar; simgeli kart ve tek satır açıklama), **Yedekleme** (indir / paylaş / geri yükle / geçmiş), **Dışa aktarma** (PDF · CSV), **Arşiv**. Başlıkta logo + sürüm ve **kapat** düğmesi; başlığın altında “2 ilaç takipte · acil yok” özeti; arşiv sayısı yeşil sayaç olarak; altta “Veriler yalnızca bu cihazda saklanır.” notu. Simgeler sayfa içi SVG sprite'ından gelir (harici istek yok, çevrimdışı çalışır). Görsel kontrol: `design/menu-preview.html`.
- **Hatırlatıcılar (ayrı menü sayfası):** ☰ çekmecesindeki **Hatırlatıcı** kısayolu, ＋ → Hatırlatıcı veya uyarı bandındaki kısayol açılır pencere yerine **tam ekran bir sayfa** açar: solda **‹ Geri**, “Hatırlatıcılar” başlığı, **kaç hatırlatıcı olduğunu yazan sayaç** (ör. “2 hatırlatıcı”) ve 🔔 simgesi; gövdede kısa açıklama + kaydırılan hatırlatıcı kartları (başlık · **iri saat rozeti** · tekrar etiketi · sıradaki alarm (saati kalın) · Kapat/Aç · Düzenle · Sil), altta sabit **＋ Yeni hatırlatıcı** şeridi. Kullanım saati kartın en belirgin öğesidir: saat simgeli yeşil rozet içinde **24 px** (liste kartlarında 19 px), tabular rakamlar; saatlik hatırlatıcıda yalnızca dakika (`:20`) yazılır. Sayfa uygulamayla aynı genişliktedir (`max-width:900px`), 160 ms yumuşak geçiş vardır (`prefers-reduced-motion` açıksa kapalı); Geri/Esc kapatır (native `<dialog>`, odak sayfada kalır). Görsel kontrol: `design/reminder-menu-preview.html`.

- **Menüler tam sayfa açılır (Ayarlar · Hatırlatıcılar · İletişim · Kullanım geçmişi · Yedek geçmişi):** hepsi arşiv görünümüyle aynı mantıkta açılır — modal pencere (karartılmış arka plan + ortada kutu) yok. Sayfa `<dialog>` öğesidir ama **modal olmayan** `show()` ile açılır; bu yüzden üst çubuk karartılmaz, ☰ ve 🏠 çalışmaya devam eder. Sayfa `position:fixed` ve `top:var(--topbar-h)` ile üst çubuğun hemen altında başlar (yükseklik JS ile ölçülür); açıkken arka plan kaymaz, ＋ düğmesi gizlenir. Her sayfanın başında **‹ Geri** + başlık + sağda simge, gövdede kaydırılan içerik, varsa altta sabit işlem şeridi (Ayarlar: Test bildirimi · Kaydet; Geçmiş: Doz kaydı · Doktor raporu · CSV; Yedek geçmişi: Geçmişi temizle). Aynı anda tek sayfa açıktır: menüden başka bir sayfaya geçilince önceki kapanır. Görsel kontrol: `design/pages-preview.html`, üst çubuk için `design/home-preview.html`.

- **Hatırlatıcı formu (Yeni hatırlatıcı):** üç bölümlü düzen — **Ne için?** (tür + ilaç/randevu başlığı), **Ne zaman?** (tekrar, saat, haftanın günü / ayın günü, hızlı saat çipleri), **Geçerlilik** (başlangıç/bitiş + anahtar görünümlü **Etkin**). Üstte **canlı özet** satırı seçimleri tek cümlede yazar (“Her gün 21:00 · Parol 500 mg · 25.12.2026’dan itibaren”); anahtar kapatılınca özet grileşir ve “… · kapalı” eklenir. Alanlar en az 44 px yüksekliğinde, dar ekranda tek kolona düşer, düğmeler altta yapışkan şeritte kalır; koyu tema karşılıkları vardır. Görsel kontrol sayfası: \`design/reminder-preview.html\`.
- **Hatırlatıcılar ve alarmlar** (🔔 çekmecede): liste iki bölüme ayrılır — **Aktif** (açık hatırlatıcılar; ertelenen satır kendiliğinden açılır) ve **Kapalı** (varsayılan katlı). Tur 36’da **Yaklaşan** bölümü kaldırıldı. İlaç kullanımı ve randevu için saatlik / günlük / haftalık / aylık tekrar eden alarmlar; alarm zamanı gelince sesli/titreşimli pencere açılır, **5 dk ertele** (en fazla **4** kez) ve **Kullandım/Kapat** düğmeleri; 4 erteleme bitince alarm tamamen kapanır ve kullanılmayan ilaç için **ekranın üstünde kırmızı uyarı** görünür; **ertelenen alarm artık gizlenmez:** doz Bugün kartının **Alınmadı** listesinde ve hatırlatıcılar menüsünde “Ertelendi · 12:05’de tekrar çalacak · 2/4” künyesiyle görünür, tek dokunuşla **Aldım/Kullandım** denip alarm kapatılabilir; APK'da uygulama kapalıyken **tam ekran alarm** (kilit ekranının üzerinde, ses + titreşim) çalar
- Ayarlar: tema (Sistem/Açık/Koyu), punto (Küçük/Normal/Büyük/Çok büyük — **varsayılan: Küçük**), bildirim ayarları: aç/kapat, kaç gün önce (0–30), hangi tarihe göre (mevcut doz bitişi / doz bitiş tarihi / ikisi), ses ve titreşim, test bildirimi
- Seçilen tarihten ayarlanan gün kadar önce bildirim; uygulama açıkken düzenli kontrol, APK'da kapalıyken yerel bildirim
- Cihazda tutulan otomatik yedek geçmişi: her değişiklikte son 10 kopya, "Yedek geçmişi" ekranından geri yükleme
- **Görsel dil (kart listesi):** ilaç satırları ayrık **kart** olarak çizilir (yuvarlak köşe, hafif gölge, kartlar arası boşluk); her kartın solunda duruma göre renklenen **4 px şerit** (acil kırmızı · yakın turuncu · yaklaşan sarı · rahat yeşil) ve başlığın altında 30 günlük ihtiyaca göre **stok çubuğu** bulunur. Beş bilgi satırı korunur ama etiket solda sönük, değer sağda kalın ve kesikli çizgiyle ayrılır. Liste boşken gri metin yerine ikon + **“İlk ilacını ekle”** düğmesi çıkar. Satır açılması, ＋ menüsü ve geri al şeridinde 150–200 ms yumuşak geçiş vardır (`prefers-reduced-motion` açıksa kapanır); ikincil metin renkleri WCAG AA kontrastına çekildi. Tasarım alternatifleri `design/ui-lab.html` dosyasında.
- **Klavye ve odak yönetimi:** tüm pencerelerde açılışta ilk alana odak verilir, **Tab / Shift+Tab** odağı pencerenin içinde döndürür (arkadaki sayfaya kaçmaz), **ESC** pencereyi kapatır ve odak pencereyi açan düğmeye geri döner. İç içe pencerelerde ESC yalnız **en üsttekini** kapatır; kilit ekranı ESC ile açılmaz, alarm penceresi ESC ile kapanmaz.
- **Liste görünümü (Ayarlar → Liste görünümü):** **Kart (geniş)** varsayılan; **Kompakt (halka)** seçilirse liste tek kart içinde birleşir, rozet yerine sağda **kalan gün halkası** görünür (doluluk 30 günlük ölçeğe göre, renk durum tonundan, `aria-hidden`; gün sayısı ekran okuyucuya rozet metninden ulaşır). Beş bilgi satırı kompakt görünümde iki kolonda kalır. Seçim cihazda saklanır, tek adımda karta dönülür.
- **Üst bölge rötuşu:** arama satırı kaydırmada yapışkan değildir (listeyle kayar), arama kutusu odaklanınca yeşil halka alır; ＋ menüsü ve çekmece kart diliyle aynı köşe/gölge/geçişi kullanır.
- **Geçmiş ekranı uyum halkaları:** 7 günlük, 30 günlük ve geçen haftanın uyum yüzdeleri mini halka olarak çizilir (%85+ yeşil, %60+ turuncu, altı kırmızı; kayıt yoksa gri). Yüzde metni halkanın içinde okunur kalır.
- Kalıcı görünüm tercihi: seçilen **sıralama** cihazda saklanır (`ilac-takip-sort-v1`), uygulama yeniden açıldığında son seçim geri gelir (Tur 26'da filtre tercihi kaldırıldı)
- Aynı tarayıcıda açık sekmeler arasında otomatik senkron (son yazan kazanır sorunu yok)
- PWA manifesti ve çevrimdışı uygulama kabuğu

## APK (Capacitor + Android)
Depo hem GitHub Pages PWA'sı hem de Capacitor Android kabuğu olarak kullanılabilir. Web kökü (`index.html`, `app.js`, ...) kaynak olarak kalır; `scripts/build-web.mjs` bunları `www/` klasörüne kopyalar, Capacitor de `android/app/src/main/assets/public` içine aktarır. `www/` ve Android build çıktıları `.gitignore` içindedir.

```bash
npm install
npm run sync          # www/ üret + Android projesine kopyala
npm run android:open  # Android Studio ile aç
npm run android:build   # komut satırından debug APK (android/app/build/outputs/apk/debug/)
npm run android:release # imzalı release APK + AAB (android/keystore.properties veya env gerekir)
npm run icons           # simgeleri tek kaynaktan yeniden üret (ImageMagick)
```

Gereksinimler: Node 22+, JDK 17/21 ve Android SDK (Android Studio ile birlikte gelir).

- **Paket adı / ad:** `com.ozzkkk.ilactakip`, "İlaç Takip" (`capacitor.config.json`).
- **Durum çubuğu / güvenli alan:** Android 15+ (targetSdk 35) uygulamayı zorunlu olarak edge-to-edge çizer; bu yüzden `MainActivity` gerçek durum çubuğu + çentik yüksekliğini `--safe-top` / `--safe-bottom` CSS değişkenlerine yazar (`systemBars()` + `displayCutout()`), sayfa da `.topbar` üst boşluğunu bu değere göre verir. Tarayıcıda ve iOS'ta aynı değişkenlerin varsayılanı `env(safe-area-inset-*)` olduğu için uygulama adı ve menü saat/bildirim çubuğunun altında kalmaz.
- **İmzalama:** Play Store veya cihaza kalıcı kurulum için kendi keystore'unuzla release APK/AAB alın (`*.jks`/`*.keystore` `.gitignore` içinde). Debug APK yalnızca test içindir.
- **Bildirimler:** APK içinde tarayıcı bildirimi yerine `@capacitor/local-notifications` kullanılır; hatırlatıcı/alarm zamanları ise özel Kotlin tam ekran alarm servisine (`FullScreenAlarm` köprüsü) gider, böylece aynı doz iki kez çalmaz. Menüdeki **Bildirim ayarları** ekranındaki seçimlere göre (kaç gün önce, hangi tarih, ses) her ilaç için **09:00**'da cihazda zamanlanmış bildirim kurulur; liste/ayar değişince eski bildirimler iptal edilip yeniden kurulur. Cihaz yeniden başlatıldığında eklentinin `BOOT_COMPLETED` alıcısı zamanlamayı geri yükler. "Test bildirimi" düğmesi izni ve sesi cihazda doğrular.
- **Bildirim tonu:** Tarayıcıda ses/titreşim işletim sistemi tarafından yönetilir (özel ton seçilemez). APK'da "ses kapalı" seçeneği `silent` olarak uygulanır; özel bir ton dosyası istiyorsanız `android/app/src/main/res/raw/` altına ses ekleyip `sound` alanını o dosya adıyla göndermek gerekir.
- **Android izinleri:** `POST_NOTIFICATIONS` (Android 13+ izin diyaloğu), `SCHEDULE_EXACT_ALARM` (tam zamanlı uyarı; kullanıcı cihaz ayarlarından kapatabilir), `RECEIVE_BOOT_COMPLETED`, `VIBRATE`.
- **Gizlilik:** `android:allowBackup="false"` — ilaç verisi Android yedeğine/Drive'a kendiliğinden çıkmaz, cihazda kalır. Uygulama verisi silinirse otomatik yedek geçmişi de silinir; kalıcı yedek için **Yedek indir** (JSON) veya **Yedeği paylaş** kullanılır.

- **Dosya teslimi (Tur 30):** tarayıcıda yedek/PDF/CSV `a[download]` ile iner. APK'da Capacitor WebView'ının indirme dinleyicisi olmadığı için aynı yol sessizce boş dönüyordu; artık **native `SaveFile` köprüsü** var (`SaveFilePlugin.kt`, MainActivity'de kayıtlı):
  - **Yedek indir** → dosya **İndirilenler/İlaç Takip/** klasörüne yazılır (Android 10+ MediaStore, izin gerekmez; Android 9 ve altında `WRITE_EXTERNAL_STORAGE` istenir, manifestte `maxSdkVersion="28"`). Uygulama silinse bile dosya telefonda kalır.
  - **Yedeği paylaş** → Android paylaşım menüsü (WhatsApp · Drive · e-posta) `FileProvider` ile açılır; Drive'a gönderilen yedek telefon kaybında da durur.
  - PDF ve CSV dışa aktarmaları da aynı köprüden geçer; kaydetme başarısız olursa (ör. izin reddi) otomatik olarak paylaşım menüsüne düşer. Durum satırı kaydedilen yolu gösterir: “kaydedildi: İndirilenler/İlaç Takip/ilac-takip-yedek-2026-12-24.json”.
- **Web davranışı:** Tarayıcıda çalışırken bu köprü devre dışıdır; in-app uyarı paneli ve (izin verilirse) Web Notification aynen kullanılır.
- **CI (debug):** `.github/workflows/android.yml` elle tetiklendiğinde debug APK üretip artifact olarak (`ilac-takip-debug-apk`) yükler; imzalama anahtarı gerekmez. **publish_release: true** verilirse APK, `apk-<sürüm>` etiketiyle **GitHub Releases**'e eklenir ve tek tıkla indirilebilir (telefona kurulabilir): [Releases](https://github.com/ozzkkk/ilachatirlatici/releases) — son test APK'sı `apk-2026.12.25.22`.
- **CI (release):** `.github/workflows/android-release.yml` imzalı `app-release.apk` + `app-release.aab` üretir ve isteğe bağlı olarak AAB'yi Play Console'a **internal** kanala taslak olarak yükler. Gizli değerler: `ILAC_KEYSTORE_BASE64`, `ILAC_KEYSTORE_PASSWORD`, `ILAC_KEY_ALIAS`, `ILAC_KEY_PASSWORD`, `PLAY_SERVICE_ACCOUNT_JSON`. Anahtar tanımlı değilse derleme yine çalışır ama çıktı imzasızdır.
- **Sürüm:** `versionName` ve `versionCode` yalnızca `version.json`'dan gelir (`yıl*1e6 + ay*1e4 + gün*100 + sıra`), yani her sürümde Play'in istediği artan kod kendiliğinden oluşur.

### Google Play'de yayınlama
Depoda yayın için gereken her şey hazır; yalnızca **hesap, anahtar ve mağaza kaydı** sizin adınıza yapılmalı:

| Adım | Kaynak |
|---|---|
| Adım adım yayın rehberi (hesap, keystore, AAB, test kanalları, üretim) | `docs/play-yayin.md` |
| Mağaza adı / kısa / tam açıklama (TR) | `store/listing-tr.md` |
| Data safety formu cevapları | `store/data-safety.md` |
| İçerik derecelendirme + hassas izin gerekçeleri | `store/content-rating.md` |
| Sürüm notları (Play formatı: `dil/whatsNew`) | `store/release-notes/` |
| Simge 512×512 (alfa yok) + öne çıkan grafik 1024×500 | `store/assets/` |
| Ekran görüntüsü gereksinimleri ve çekim listesi | `store/screenshots/README.md` |

### Planlanan: aile takibi (henüz uygulanmadı)
Aile üyelerinin kullandığı ilaçların uzaktan izlenmesi (aile koduyla katılma, doz durumu ve gecikme takibi,
uyarı gönderme) için tasarım ve uygulama planı belgelenmiştir; **kod eklenmemiştir**, uygulama bugünkü gibi
tamamen çevrimdışı çalışır: `docs/aile-takibi-plani.md`.
| Gizlilik politikası (Play'e URL olarak verilir) | `privacy.html` → https://ozzkkk.github.io/ilachatirlatici/privacy.html |

Keystore üretimi (anahtar sizde kalır, depoya **girmez**):

```bash
keytool -genkeypair -v -keystore ilac-takip-upload.jks -alias ilac-takip \
  -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 ilac-takip-upload.jks > keystore.b64
gh secret set ILAC_KEYSTORE_BASE64 < keystore.b64
```

Uygulama içinden **Menü → İletişim → Gizlilik politikası** bağlantısı `privacy.html` sayfasını açar; Play, mağaza
girişindeki gizlilik URL'sinin herkese açık ve erişilebilir olmasını zorunlu tutar.

## Sınırlamalar
- Veriler cihazın/tarayıcının yerel depolamasında tutulur; cihazlar arası senkronizasyon ve otomatik bulut yedeği yoktur.
- Otomatik yedek kopyaları yalnızca bu cihazda ve uygulamanın depolama alanında durur; uygulama verisi silinirse kopyalar da silinir.
- Uygulama kapalıyken tam zamanında bildirim için Push API ve sunucu tarafı zamanlama gerekir; bu statik GitHub Pages sürümünde etkin değildir.
- PDF aktarma **metin katmanından** yapılır (`page.getTextContent()`); OCR/görsel tanıma bağımlılığı Tur 35'te kaldırıldı. Taranmış (görüntü) PDF'lerde metin olmadığı için kullanıcı Excel/CSV'ye yönlendirilir.
- **Tam ekran alarm (APK):** `android/app/src/main/java/com/ozzkkk/ilactakip/alarm/` altındaki Kotlin bileşenleri çalar saati yönetir: `AlarmScheduler` (`AlarmManager.setAlarmClock`, tam zamanlı) → `AlarmReceiver` → `AlarmService` (ön plan, döngüde alarm sesi + titreşim, `setFullScreenIntent` bildirimi) → `AlarmActivity` (kilit ekranının üzerinde açılır; **Kullandım / 5 dk ertele / Kapat**). Ertelemeler cihaz tarafında yeniden planlanır, 4. ertelemeden sonra alarm kapanır. Cihaz yeniden başlarsa (`BootReceiver`) gelecekteki alarmlar yeniden kurulur. Kararlar `AlarmActions` üzerinden web katmanına aktarılır (`consumeActions`).

- **Alarm izinleri (Tur 31) — uygulama kapalıyken çalması için:** Android 12+ arka planda ön plan servisi başlatmayı, 13/14+ ise tam zamanlı alarmı kısıtlar. `SCHEDULE_EXACT_ALARM` izni verilmediği sürece `setAlarmClock` `SecurityException` atar; eski kod sessizce yaklaşık `set()` alarmına düşüyordu → uygulama kapalıyken alarm **gecikiyor veya hiç çalmıyordu** (ayrıca yaklaşık alarm ön plan servisi başlatma muafiyeti vermediği için servis de başlamıyordu). Düzeltmeler:
  - **İzin kartı:** Hatırlatıcılar sayfasının başında 4 satırlık durum kartı (tam zamanlı alarm · kilit ekranında pencere · pil kısıtlaması yok · bildirimler). Kapalı satırlar kırmızı, tek düğme sıradaki eksik izni açar (`ACTION_REQUEST_SCHEDULE_EXACT_ALARM`, `ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT`, `ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`, bildirim ayarları). Ayar ekranından dönüşte durum kendiliğinden tazelenir ve izin verildiyse alarmlar yeniden kurulur.
  - **Deneme alarmı:** “5 sn sonra dene” düğmesi 5 saniyelik alarm kurar — uygulamayı kapatıp test etmek için.
  - **Uyku dostu zincir:** `setAlarmClock` → (izin yoksa) `setExactAndAllowWhileIdle` → `setAndAllowWhileIdle` → `set`; planlama JS'e `exact` bilgisini döndürür.
  - **Servis başlatılamazsa bildirim yedeği:** `AlarmReceiver` ön plan servisini başlatamazsa aynı yüksek öncelikli, `setFullScreenIntent`'li alarm bildirimi `AlarmNotifier` ile doğrudan gösterilir (kanal sesi çalar) — alarm sessiz kalmaz.
  - **Bilinen sınırlar:** Ayarlardan **durdurulan (force-stop)** uygulamanın alarmları silinir (uygulamayı bir kez açmak gerekir); Xiaomi/Huawei/Samsung gibi üreticiler “otomatik başlatma” iznini ayrıca isteyebilir.
- **Kilit ekranı (Tur 38):** alarm penceresi kilit ekranının **üzerinde** açılır (`setShowWhenLocked` + `setTurnScreenOn`, ayrıca eski API bayrakları). Önceden `requestDismissKeyguard()` çağrılıyordu; güvenli kilitte bu çağrı kilidi açmıyor, PIN/desen ekranını açıp alarmı **gizliyordu** (ses vardı, pencere yoktu). Artık kilit ekranı hiç kaldırılmaya çalışılmaz; pencere `@style/AppTheme.Alarm` (opak, koyu) temasıyla çizilir, uygulama öne gelince bayraklar `onResume` ile tazelenir. Android 14+ “tam ekran bildirim” izni kapalıysa yalnız ses + bildirim gelir; Ayarlar → **Alarm izinleri** kartı bunu kırmızı gösterir ve tek dokunuşla izin ekranını açar.
- **APK güncellemesi (Tur 38):** tüm APK'lar depodaki **sabit** `android/app/ilactakip-debug.p12` (PKCS12, alias `ilactakip`) anahtarıyla imzalanır. Önceden GitHub runner'ı her derlemede rastgele debug anahtarı üretiyordu; imza değiştiği için yeni APK eskisinin üzerine kurulamıyor, uygulamayı kaldırmak gerekiyordu. `versionCode` `version.json`'dan türetildiği için her sürümde artar; iş akışı anahtar yoksa derlemeyi durdurur ve imza parmak izini günlüğe yazar. (Yalnız 2026.12.25.41 ve öncesi rastgele imzalıydı: bir kez kaldırıp kurmak yeterli.)
- **Kod temizliği I — ilk modül + CSS tekilleştirme (Tur 47, inceleme raporu):** davranış değişikliği yok. app.js’in ilk modülü ayrıldı: `common.js` (saf tarih/saat + metin yardımcıları; index.html, sw.js, build ve test yürüteci aynı yükleme sözleşmesinde; app.js tanımları yeniden yapmaz). styles.css’te 42 seçicideki 68 üst düzey tekrar blok, son blok kazanır kuralıyla tekilleştirildi — etkin değerler birebir korundu, görünüm değişmedi. Test: `test/structure-modules.test.cjs` (14 kontrol).
- **Kod temizliği II — settings.js + ölü CSS temizliği (Tur 48, inceleme raporu):** davranış değişikliği yok. Ayarlar şeması (`SETTINGS_STORE`, `DEFAULT_SETTINGS`, `normalizeSettings`, `readSettings`, `let settings`) `settings.js` modülüne taşındı; `persistSettings` (`$` ile durum mesajı yazar) app.js’te kaldı. `styles.css`’ten 9 kullanılmayan sınıf seçicisi ve `@media` içi kalıntıları temizlendi. `privacy.html` sürüm bilgisi `2026.12.25.52+` olarak güncellendi. Test: `test/structure-modules.test.cjs` (23 kontrol).
- **Kod temizliği III — theme.js modülü (Tur 49, inceleme raporu):** davranış değişikliği yok. Tema ve liste görünümü işlevleri (`preferredDark`, `resolvedTheme`, `applyListView`, `applyTheme` + sistem renk şeması dinleyicisi) `theme.js` modülüne taşındı; yükleme sırası `common.js → settings.js → theme.js → app.js`. Test: `test/structure-modules.test.cjs` (29 kontrol).
- **Kod temizliği IV — lock.js + reminders.js modülleri (Tur 50, inceleme raporu):** davranış değişikliği yok. `uid` yardımcısı `common.js`’e taşındı. PIN kripto ve kilitleme politikası yardımcıları (`pinHash`, `pinSalt`, `pinHashV2`, `pinLockRemainingSeconds`, `pinLockSecondsForFails`, `pinLockedMessage`) `lock.js` modülüne; hatırlatıcı/alarm sabitleri ile `normalizeReminder` ve `readReminders` işlevleri `reminders.js` modülüne ayrıldı. Yükleme sırası `common.js → settings.js → theme.js → lock.js → reminders.js → app.js`. Test: `test/structure-modules.test.cjs` (37 kontrol).
- **Harici bağımlılıklar ve çevrimdışı kullanım:** temel ilaç takibi, hatırlatıcılar, alarmlar, geçmiş ve yedekleme tamamen cihazda (`localStorage`) çevrimdışı çalışır. Yalnızca **PDF** (`PDF.js` metin katmanı) ve **Excel/XLSX** (`SheetJS / xlsx`) içe aktarma kütüphaneleri gerektiğinde harici CDN’den yüklenir; OCR / görsel tanıma kullanılmaz.
- **Bildirim gizliliği + okuyucu göstergesi (Tur 46, inceleme raporu):** Ayarlarda **“Bildirimde yalnız ‘İlaç zamanı’ göster”** seçeneği — açıkken bildirim ve alarm gövdelerinde ilaç adı, doz ve randevu başlığı gizlenir (yalnız saat görünür: “Ayrıntılar için uygulamayı açın · 15:00.”); stok bildirimi “Bir ilacınızın …” der; kapatınca alarmlar eski gövdelerle yeniden planlanır. “+” menüsünde **PDF/Excel okuyucu göstergesi**: “PDF ve Excel okuyucu hazır” ya da çevrimdışı uyarısı dosya seçmeden önce görünür. Test: `test/notification-privacy.test.cjs` (29 kontrol).
- **İçe aktarma önizleme özeti + stok filtreleri (Tur 45, inceleme raporu):** Excel/PDF onay ekranında tek satırlık **özet** görünür: okunan kayıt, kaydedilecek yeni, tekrar, eksik ad, geçersiz tarih sayısı; her düzenlemede canlı tazelenir. Tekrar ve eksik satırlar da **listelenir** (adını yazan kaydedebilir; tekrarlar “Onayla ve kaydet”te atlanır). Liste başlığında **stok filtresi** seçmeliği: Tümü / Stoku biten (stok 0) / Azalan stok (≤7 gün) / Yakında biten (reçete veya stok bitişi ≤7 gün); arama + sıralama + sayfalama ile uyumlu, tercih cihazda saklanır. Test: `test/filter-import.test.cjs` (40 kontrol).
- **Test/yayın güvenilirliği (Tur 44, inceleme raporu):** tanılama tamamlandı (son senkronizasyon + son senkron hatası kartta; senkron kaydındaki `alarms[0].at.getTime()` TypeError düzeltildi — exact durumu artık güncelleniyordu); tarih etiketi “Stok Bitişi (tahmini)”; PDF/Excel hata mesajlarına çözüm adımı; saat dilimi değişimi algılanır ve yeniden planlanır; README'ye 12 senaryolu **Cihaz test kontrol listesi** eklendi. Test: `test/release-readiness.test.cjs`.
- **Veri güvenliği ve yedekleme (Tur 43, inceleme raporu):** PIN artık **PBKDF2-SHA256** (100.000 tur, rastgele 16 B tuz, 256 bit) ile saklanır; eski özet kayıtları ilk başarılı girişte otomatik yükseltilir (Web Crypto yoksa eski yol korunur). 3. yanlış denemeden sonra **artan bekleme** (30 sn → 5 dk üst sınır) — sayaçlar ayarlarda kalıcıdır ve yedek tercihlerine girmez. **Geri yükleme atomiktir**: hedef değerler önce hazırlanır, yazma hatasında eski veriler geri yazılır. Otomatik yedek kopyaları **sabitlenebilir** (budamadan muaf); Yedek geçmişi ekranında **son yedek** (tarih · boyut · içerik · biçim sürümü), yedeği olmayana yönlendirme ve “yalnızca bu cihazda saklanır” uyarısı görünür. Gizlilik sayfasında PIN’in verileri şifrelemediği açıkça yazar. Test: `test/data-security.test.cjs`.
- **Alarm güvenilirliği (Tur 42, inceleme raporu):** erteleme yalnız tek noktadan kaydedilir (10/15 dk korunur, sayaç bir artar); 48 alarm sınırı yerine en yakın **200** alarm öncelikli kurulur ve pencere her senkronda devredilir; kuyruk (12) taşınca taşan alarm "Kaçırıldı" işaretlenir; `rescheduleAll` depoyu başta boşaltmaz, başarısız kayıt korunur; izin kartında planlanan alarm sayısı + sıradaki alarm görünür. Test: `test/alarm-reliability.test.cjs`.
- **Hatırlatıcı ⋮ menüsü + takvimden gün seçimi (Tur 41):** hatırlatıcı satırlarındaki ⌄ oku ve işlem düğmeleri tek **⋮** menüye taşındı (Kapat/Aç · Düzenle · Sil); satıra dokunmak bilgi bloğunu (Sıradaki · Günlük doz · Ertelendi) açar, ertelenen dozda "Kullandım" yerinde durur. Kullanım geçmişi takvimi düğmelere dönüştü: bir gün seçilince **o günün kayıtları** panelde listelenir (planlı + kayıtlı, elle eklenenler dahil), tekrar dokunma veya "Kapat" temizler. Kayıt sınırı ipucu: **400 doz kaydı**, "Son kayıtlar" son 60 kayıt, takvim son 5 hafta.
- **Formda tek doz alanı (Tur 40):** "Günlük kullanım" ile "Bir kullanımda (doz)" tek alanda birleştirildi (`Günlük kullanım (doz)` + birim seçmeliği). Hatırlatıcı/alarm/detay metinleri günlük kullanımdan okunur ("Günlük 2 tablet"); eski `doseAmount` alanı kayıtlardan silinir (düzenle-kaydet sonrası). Stok günü tahmini aynı alandan hesaplanır.
- **İlaç kartı ⋮ menüsü (Tur 39):** kart sağındaki ⌄ oku ve altındaki düğme satırı kaldırıldı; yerine tek **⋮** düğmesi ve açılır menü geldi (Ayrıntılar · Düzenle · ＋ Stok ekle · −1 doz · Sil; arşivde Arşivden çıkar). Aynı anda tek menü açık kalır; dışa dokunmak veya Escape kapatır. Kart gövdesine dokunmak detay sayfasını açmaya devam eder. Test: `test/medicine-menu.test.cjs`.
- **Alarm sınırı:** Tam ekran davranış için Android 14+ `USE_FULL_SCREEN_INTENT` izninin verilmiş olması gerekir; izin yoksa yüksek öncelikli bildirim gösterilir ve dokununca alarm penceresi açılır. Tarayıcıda (PWA) tam ekran alarm yoktur: uygulama açıkken uygulama içi alarm penceresi, kapalıyken Web Notification çalışır. 4 erteleme sonrası alarm tamamen kapanır ve kullanılmayan ilaç "Kullanılmadı" uyarısıyla ekranın üstünde görünür.
- **Yedek kapsamı (sürüm 2):** "Yedek indir" JSON'u ilaç listesinin yanında **hatırlatıcıları, doz geçmişini, doz notlarını/sebeplerini, ayarları ve sıralama tercihini** de taşır; yeni cihazda "Yedekten geri yükle" hepsini birlikte getirir (sürüm 1 yedekler de açılır, yalnız ilaç listesini yükler). **Kilit PIN'i ve biyometri kimliği hiçbir zaman yedeğe yazılmaz** (cihaza bağlıdır).
- **PDF yazı tipi:** gömülü dosya yalnızca Türkçe + Latin harflerini, rakamları ve yaygın noktalama/sembolleri içeren bir alt kümedir (`DejaVuSans-TR.ttf`). Çok özel simgeler (ör. emoji, CJK) PDF'te boş kutu olarak çizilir; yeni bir harf kümesi gerekirse `pyftsubset` ile yeniden üretilmelidir.
- **Biyometri:** WebAuthn platform doğrulayıcı gerektirir; masaüstü tarayıcılarda parmak izi yerine cihaz PIN'i/Windows Hello sorulabilir. iOS/Android web görünümünde cihazın kendi biyometri penceresi açılır, uygulama biyometrik veri saklamaz.
- **Görsel regresyon testi yok:** bu ortamda tarayıcı (Playwright/Chromium) bulunmadığı için ekran görüntüsü karşılaştırması yapılamaz; `structure.test.cjs` bunun yerine ölçülebilir DOM/CSS sözleşmelerini doğrular.
- İlk PDF/Excel kullanımı için ilgili CDN kütüphanelerinin indirilmesi gerekir.
- İçe aktarılan kayıtlar kaydedilmeden önce kullanıcı tarafından doğrulanmalıdır. Eksik alanlar otomatik tamamlanmaz.
- Stok bitiş tarihi, girilen mevcut miktar ve günlük kullanım üzerinden yapılan tahmindir; tıbbi doz önerisi değildir.
- Stok düşümü günde bir kez, ilacın düşüm saatinde (hatırlatıcı saati veya Ayarlar’daki saat) uygulanır; uygulama o saatte kapalıysa bir sonraki açılışta hesaplanır ve aradaki tam günler tek seferde düşülür.

## Cihaz test kontrol listesi

Otomatik testler (jsdom) gerçek Android cihaz davranışını kapsamaz. Her test APK sürümünden sonra aşağıdaki senaryoları kendi telefonunuzda deneyin (inceleme raporu 5.2):

1. Uygulama **açıkken** alarm.
2. Uygulama **arka planda** alarm.
3. Telefon **kilitliyken** alarm (pencere kilit ekranının üzerinde açılmalı).
4. Uygulama **kapatıldıktan sonra** alarm.
5. Telefon **yeniden başlatıldıktan** sonra alarm (Ayarlar → Alarm izinleri kartında "Planlanan alarm" sayısı düşmez).
6. **5 dakika erteleme** (sayaç +1, ses 5 dk sonra yeniden başlar).
7. **10 dakika erteleme** (kayda 10 dk yazılır — 5 dk'ya düşmez).
8. **15 dakika erteleme** (4 ertelemeye kadar; 5. erteleme yalnız bildirim).
9. **Aynı anda birden fazla alarm** (kuyruk; dolarsa taşan "Kaçırıldı" işaretlenir).
10. **Tam ekran/pencere izni kapalıyken** davranış (yalnız ses + bildirim; kart kırmızı uyarır).
11. **Pil tasarrufu açıkken** davranış (alarm gecikebilir; kart "Pil kısıtlaması yok" satırını gösterir).
12. **Saat dilimi değişikliğinden** sonra (mesaj çıkar, alarmlar yeni saate göre yeniden planlanır; test: bölgeyi değiştirip uygulamayı açın).
13. **Widget: kesin 3 × 2 yerleşim ve yeniden boyutlandırma** (Samsung One UI dahil): widget yalnızca **iki satırdır** — 1. satırda solda "Sıradaki İlaç" + ilaç adı, sağda büyük saat; 2. satırda ALINDI / BEKLİYOR / ALINMADI. Başka satır/başlık yoktur (eski "İlaç Takip · Bugün" başlığı kaldırıldı, boş durum mesajı yalnız veri yokken görünür). Kartlar **her boyutta tek satırda**, eşit genişlikte ve **içeriği kadar yüksektir** (`wrap_content`; widget büyüse de kutu uzamaz), etiket ve sayılar kesilmez. Boyutlar tek kaynaktan (`WidgetSizePolicy`) türetilir: varsayılan **3 × 2 hücre = 180 × 220dp** (`targetCell*` 3 × 2, Android 11 ve altı için `minWidth/minHeight`), yatay alt sınır 178dp, dikey alt sınır 150dp (iki satırlık içerik en büyük yazı ölçeğinde 130dp ister). `onAppWidgetOptionsChanged` taze `newOptions` paketini kullanır, Android 12+'ta boyut başına ayrı `RemoteViews` varyantı üretilir — yani gerçek boyut değişikliği içeriğe uygulanır (test: `test/widget-resize.test.cjs`, `test/widget-spacing.test.cjs`, `test/widget-size-source.test.cjs`, `WidgetSizePolicyTest.kt`).
    Teşhis derlemesi: hata ayıklanabilir APK, launcher'ın bildirdiği boyutları, uygulanan planı ve **aynı `RemoteViews`'in gerçekten ölçülen** yüksekliğini `report.md` + `entries.jsonl` olarak toplar (yalnız debug; widget davranışını değiştirmez, ilaç verisi kaydetmez) — ölçüm protokolü: `docs/widget-diagnostics.md`.

Sorun görürseniz Ayarlar → "Uygulama kapalıyken çalması için" kartındaki satırları (planlanan alarm sayısı, sıradaki alarm, son senkronizasyon, son senkron hatası) raporla birlikte iletin.

