# Google Play'de yayınlama — uçtan uca rehber

Bu belge, İlaç Takip uygulamasını Play Console'a yüklemek için gereken her adımı sırayla anlatır.
Depoda hazır olanlar: imzalama yapılandırması, AAB üreten GitHub Actions iş akışı, mağaza metinleri,
veri güvenliği/içerik derecelendirme cevapları, gizlilik politikası ve mağaza grafikleri.

---

## 0) Hazır olanlar (depoda)

| Gereksinim | Yer |
|---|---|
| Uygulama kimliği (applicationId) | `com.ozzkkk.ilactakip` (`capacitor.config.json`, `android/app/build.gradle`) |
| Sürüm adı/kodu | `version.json` → versionName `2026.12.25.21`, versionCode `2026122521` |
| İmzalı APK + AAB üretimi | `.github/workflows/android-release.yml` |
| Debug APK (imzasız, test için) | `.github/workflows/android.yml` |
| Mağaza metinleri | `store/listing-tr.md` |
| Veri güvenliği cevapları | `store/data-safety.md` |
| İçerik derecelendirme cevapları | `store/content-rating.md` |
| Gizlilik politikası (herkese açık URL) | `privacy.html` → https://ozzkkk.github.io/ilachatirlatici/privacy.html |
| Simge (512×512, alfa yok) | `store/assets/icon-512.png` |
| Öne çıkan grafik (1024×500) | `store/assets/feature-graphic-1024x500.png` |
| Sürüm notları | `store/release-notes/tr-TR/whatsNew`, `store/release-notes/en-US/whatsNew` |

Eksik olan tek şey **hesap, anahtar ve mağaza kaydı** — onlar da sizin adınıza açılmalı (aşağıda).

---

## 1) Play Console hesabı (yalnızca siz yapabilirsiniz)

1. https://play.google.com/console adresinden **geliştirici hesabı** açın (tek seferlik **25 USD**).
2. Kimlik doğrulama: kişisel hesapta kimlik + adres doğrulaması gerekir (1–3 gün sürebilir).
   Kurumsal/kuruluş hesabı açacaksanız D-U-N-S numarası istenir.
3. Hesap doğrulandıktan sonra **Create app**:
   - App name: `İlaç Takip — Hatırlatıcı`
   - Default language: Türkçe
   - App or game: **App** · Free or paid: **Free**
   - Declarations: Play politikalarını kabul edin.

> Kişisel (bireysel) geliştirici hesaplarında üretime açılmadan önce **en az 12 test kullanıcısıyla
> 14 gün kapalı test** zorunludur (Google'ın 2023 sonrası kuralı). Bunu 6. adımda planlıyoruz.

---

## 2) Yükleme anahtarı (upload keystore) oluşturun

Bu anahtar **sizde kalmalı**; kaybederseniz Play App Signing sayesinde Google'dan sıfırlatma talep edebilirsiniz
ama süreç uzar. Güvenli bir yerde yedekleyin.

```bash
keytool -genkeypair -v -keystore ilac-takip-upload.jks -alias ilac-takip \
  -keyalg RSA -keysize 2048 -validity 10000
# Soruları doldurun (ad, kurum, ülke) ve iki parolayı not edin.
```

Base64'e çevirip GitHub'a gizli değer olarak ekleyin (depo → Settings → Secrets and variables → Actions):

```bash
base64 -w0 ilac-takip-upload.jks > keystore.b64
gh secret set ILAC_KEYSTORE_BASE64  < keystore.b64
gh secret set ILAC_KEYSTORE_PASSWORD            # keystore parolası
gh secret set ILAC_KEY_ALIAS --body ilac-takip  # alias
gh secret set ILAC_KEY_PASSWORD                 # anahtar parolası
```

Yerelde derlemek isterseniz: `android/keystore.properties.example` dosyasını `android/keystore.properties`
olarak kopyalayıp doldurun (bu dosya `.gitignore`'da).

---

## 3) İmzalı APK + AAB üretin

GitHub → Actions → **Android Release (APK + AAB)** → *Run workflow*.

- Gizli değerler tanımlıysa: imzalı `app-release.apk` ve `app-release.aab` artifact olarak iner.
- Tanımlı değilse: imzasız derlenir (Play'e yüklenemez, cihaz testi için imzalı APK gerekir).

Yerel alternatif (JDK 21 + Android SDK kurulu makinede):

```bash
npm ci && npm run sync
cd android && ./gradlew assembleRelease bundleRelease
# Çıktılar: app/build/outputs/apk/release/ ve app/build/outputs/bundle/release/
```

Sürüm artırmak için: `node tools/set-version.mjs 2026.12.26.1` → `npm run build:web` → `npx cap sync android`
→ yeni derleme. versionCode otomatik olarak `2026122601` olur (Play artan kod ister, bizde kendiliğinden artar).

Debug APK (hızlı test, imza gerekmez): Actions → **Build Android APK** → artifact `ilac-takip-debug-apk`.

---

## 4) Play Console'a ilk yükleme (elle)

1. Play Console → uygulamanız → **Testing → Internal testing → Create new release**.
2. **Upload** → `app-release.aab` dosyasını seçin. (Play App Signing ilk yüklemede otomatik devreye girer;
   sizden "upload key" onayı ister.)
3. Release notes: `store/release-notes/tr-TR/whatsNew` içeriğini yapıştırın.
4. **Save → Review release → Start rollout to Internal testing**.

### Otomatik yükleme (isteğe bağlı)
1. Google Cloud'da proje açın → **Google Play Android Developer API**'yi etkinleştirin.
2. Servis hesabı oluşturup JSON anahtarını indirin.
3. Play Console → **Users and permissions → Invite new users** → servis hesabı e-postası → izinler:
   *Release to testing tracks* + *Manage testing tracks*.
4. GitHub'a `PLAY_SERVICE_ACCOUNT_JSON` olarak ekleyin (JSON'un tamamı).
5. Actions → **Android Release (APK + AAB)** → *Run workflow* → **upload_to_play: true**.
   AAB, **internal** kanala **taslak** olarak yüklenir (siz onaylayınca yayına girer).

---

## 5) Mağaza girişi (Store listing)

Play Console → **Grow → Store presence → Main store listing**:

| Alan | Değer | Kaynak |
|---|---|---|
| App name | `İlaç Takip — Hatırlatıcı` (≤30) | `store/listing-tr.md` |
| Short description | `İlaç saati hatırlatıcısı, doz takibi ve uyum raporu. Veriler cihazınızda kalır.` (≤80) | aynı |
| Full description | Uzun metin (≤4000) | aynı |
| App icon | 512×512 PNG, saydamlık yok | `store/assets/icon-512.png` |
| Feature graphic | 1024×500 | `store/assets/feature-graphic-1024x500.png` |
| Phone screenshots | en az 2 (önerilen 6–8) | `store/screenshots/README.md` |
| Category | Health & Fitness → Medical | — |
| Contact email | oelver@hotmail.com | — |
| Privacy policy | https://ozzkkk.github.io/ilachatirlatici/privacy.html | `privacy.html` |

---

## 6) Uygulama içeriği formları (zorunlu)

Play Console → **Policy → App content**:

1. **Privacy policy**: yukarıdaki URL.
2. **Ads**: "No ads".
3. **App access**: tüm özellikler kısıtlamasız (PIN isteğe bağlı, varsayılan kapalı) →
   "All functionality is available without special access".
4. **Content rating** (IARC): `store/content-rating.md` cevapları → beklenen **Everyone / 3+**.
5. **Target audience**: 18+ veya 13+ seçin (uygulama genel kullanıma uygun; çocuklara yönelik değil).
   "Appeals to children" → **No**.
6. **Data safety**: `store/data-safety.md` → "No data collected", "No data shared".
7. **Government apps**: No · **Financial features**: No · **Health apps**:
   "Health & fitness" kapsamında **ilaç hatırlatıcısı** olarak beyan edin; tıbbi cihaz **değil**.
8. **Sensitive permissions** (varsa sorulur):
   - `USE_FULL_SCREEN_INTENT`: alarm/hatırlatıcı gerekçesi (metin `store/content-rating.md` içinde)
   - `SCHEDULE_EXACT_ALARM`, `POST_NOTIFICATIONS`: ilaç saati hatırlatması
   - Kamera/galeri: yalnızca kullanıcı reçete görselini OCR için içe aktardığında
9. **News app**: No · **COVID-19 apps**: No.

---

## 7) Test ve üretim

1. **Internal testing**: kendi hesabınızla katılıp APK'yı cihaza kurun; bildirim, alarm, biyometri,
   yedek geri yükleme ve reçete görseli içe aktarmayı (OCR) deneyin.
2. **Closed testing (12+ kullanıcı, 14 gün)**: kişisel hesaplarda zorunlu. Test kullanıcılarının
   e-postalarını ekleyin, katılım linkini paylaşın, 14 gün boyunca yüklü kalsın.
3. **Apply for production** → **Production → Create new release** → aynı AAB → *Start rollout*.
4. İlk inceleme genelde 1–7 gün sürer. Ret gelirse Play Console → "Policy status" mesajındaki maddeyi
   düzeltip yeni sürüm yükleyin.

---

## 8) Sürüm güncelleme akışı (her yeni sürümde)

```bash
node tools/set-version.mjs <yeni-sürüm>   # ör. 2026.12.26.1
npm run build:web && npx cap sync android
npm test                                   # tüm kontroller yeşil olmalı
git add -A && git commit -m "Sürüm <yeni-sürüm>" && git push
```

Sonra Actions → **Android Release** → AAB → Play Console → **Production → Create new release**.
Mağaza metinlerinde değişiklik varsa `store/listing-tr.md` güncellenir.

---

## 9) Sık karşılaşılan ret nedenleri ve bizdeki durum

| Ret nedeni | Bizde |
|---|---|
| Gizlilik politikası yok/erişilemiyor | `privacy.html` Pages'te yayında, uygulama içinden de açılıyor |
| Data safety formu eksik/yanlış | Cevap rehberi hazır, uygulama veri toplamıyor |
| Hassas izin gerekçesi yok | Full-screen intent + exact alarm metinleri hazır |
| Tıbbi iddia | Mağaza metni ve gizlilik sayfasında sorumluluk reddi var; teşhis/tedavi iddiası yok |
| Test kullanıcısı kuralı | 6. adımda planlandı |
| `versionCode` düşük | `version.json`'dan otomatik türetiliyor |
| Hedef API seviyesi eski | `compileSdk/targetSdk 35` (`android/variables.gradle`) |
