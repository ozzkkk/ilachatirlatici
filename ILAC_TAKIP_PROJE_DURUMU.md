# İLAÇ TAKİP — PROJE DURUMU VE DEVİR DOSYASI

**Son güncelleme:** 2027-01-02 09:10 (+03) · 2027-01-02 06:10 (UTC)
**Kapsanan son commit:** **`4775455`** — PR #140 merge commit (`main` head)
**Kapsanan durum:** PR #140 **MERGED** (2027-01-02T05:59:58Z), `main` = `4775455`, Issue #139 kapandı
**Dosya sürümü:** v3.0 (kalıcı proje hafızası — S5 birleşti, APK doğrulaması dahil)
**Depo:** https://github.com/ozzkkk/ilachatirlatici (public, varsayılan dal `main`)
**Canlı uygulama (PWA):** https://ozzkkk.github.io/ilachatirlatici/
**Uygulama adı:** İlaç Takip

> Bu dosya projenin **tek ana devir ve durum belgesidir**. Yeni her oturumda önce bu dosya
> okunur, sonra GitHub'daki gerçek durum (main SHA, açık PR'lar, issue'lar, workflow'lar)
> yeniden doğrulanır. Dosyadaki bilgi ile GitHub çelişirse **GitHub esastır** ve dosya
> düzeltilir. Doğrulanmamış bilgi bu dosyada "doğrulanmadı" olarak işaretlenir.

---

## 1. Projenin amacı ve mimarisi

İlaçların, doz bitiş tarihlerinin ve günlük doz hatırlatmalarının takip edildiği,
**tamamen cihaz içi** (bulut/senkron sunucusu olmayan) Android PWA + APK uygulaması.

* Arayüz: tek sayfa, klasik `<script>` dosyaları (`common.js → settings.js → theme.js → lock.js → reminders.js → app.js`), `index.html` + `style.css`.
* Paketleme: Capacitor ile Android WebView (APK), ayrıca GitHub Pages üzerinden PWA.
* Veri: yalnız `localStorage` (kullanıcı hesabı, sunucu, senkron yok).
* Bildirim/alarm: Web Notifications + native alarm eklentisi (Capacitor plugin), Android `AlarmManager` yolu.
* Test: Node.js + jsdom tabanlı davranış testleri (`test/*.test.cjs`), tek komut `npm test`.

**OCR / görsel tanıma çalışmaları durduruldu** (kullanıcı kararı, 2026-12-26). Karekod/barkod
okuyucu APK'da Google Code Scanner ile çalışıyor, sonradan kaldırılan OCR akışıyla karıştırılmamalı.

---

## 2. Kullanıcının kesin çalışma kuralları

1. Türkçe, kısa ve doğrudan yanıt.
2. Kod değişikliklerini Arena Agent yapar; ChatGPT/Arena çıktıları bağımsız incelenir. **Agent özetine körü körüne güvenilmez**, gerçek diff + test + CI sonucu istenir.
3. Kullanıcının Android Studio / yerel Android derleme ortamı **yok**; APK derlemeleri GitHub Actions üzerinden yapılır.
4. **Kullanıcı açıkça istemedikçe:** PR birleştirme, PR kapatma, `main` dalına doğrudan push, yeni dal/PR oluşturma (istenen iş kapsamı hariç).
5. Gereksiz refactor, bağımlılık ekleme, sürüm değiştirme, kapsam dışı değişiklik yok.
6. Mevcut çalışan özellikler bozulmaz: ilaç verisi, takip mantığı, hatırlatıcılar, yedekleme/geri yükleme, bildirimler, kilit, diğer ekranlar.
7. PR'ın açık veya `MERGEABLE` olması **birleştirme izni değildir**.
8. Fiziksel cihazda doğrulanmamış özellik (özellikle widget/launcher davranışı) doğrulanmış sayılmaz.
9. Tahmin ölçüm gibi sunulmaz; kanıt ile varsayım ayrılır.
10. **PR #119'a kullanıcı izni olmadan dokunulmaz** (PR 2026-12-30'da kapatıldı; kural tarihsel olarak geçerli, kapalı PR yeniden açılmaz).
11. Her anlamlı değişiklik bu dosyaya işlenir; eski kayıtlar silinmez, kronolojik geçmiş korunur.
12. Proje durum dosyası güncellenmeden hiçbir görev tamamlanmış sayılmaz.

---

## 3. Uygulamanın mevcut özellikleri

### 3.1 İlaç listesi ve kayıtlar
* Dikey ilaç satırları, mobilde sayfa başına 10 kayıt + sayfalama, toplu silme/arşivleme.
* Satıra seçim kutusu dışından dokununca ayrıntı açılır; aynı anda tek kayıt açık.
* Kartlarda `⋮` açılır menü (Tur 39) — eski `⌄` oku kaldırıldı.
* Sıralama: mevcut doz bitiş tarihi (varsayılan), reçete tarihi, doz bitiş tarihi.
* Arşivlenmiş kayıtlar aktif listeden ayrı; arşiv görünümü ayrı sayfa.
* Formda "günlük kullanım" ve "bir kullanımda (doz)" tek alanda birleştirildi (Tur 40).
* Arama, stok filtreleri (Tur 45), içe aktarma önizleme özeti.

### 3.2 Doz takibi / geçmiş / notlar
* Hatırlatıcı başına doz seçimi, doz onayı ("Aldım"), erteleme (5/10/15 dk), kuyruk.
* Kullanım geçmişi: "Bugünün dozları" + "Son kayıtlar" kartları kaydırmasız akar.
* Geçmiş takviminde gün seçimi (Tur 41).
* Doz notları (`DOSE_NOTE_STORE`) — neden/not metni, geçmişte görünür.
* Stok: günlük düşüm, `stockUpdatedAt`/`stockDoses`/`stockZeroAt`, stok bitiş uyarısı.

### 3.3 Bildirim ve alarm
* İlk açılışta bildirim izni bir kez istenir; izin kartı ve yeniden isteme akışı var.
* Uygulama kapalıyken alarm çalabilir (native alarm + bildirim yedeği).
* Alarm ekranı: kilit ekranında görünür, "çalan alarmı her yerden durdur", ertelenen dozlar görünür.
* Bildirim gizliliği: açıkken bildirimde yalnız "İlaç zamanı" yazar, ilaç adı/gizli ayrıntı görünmez (varsayılan: gizlilik açık).
* Test bildirimi gönderme, teknik alarm günlüğü.

### 3.4 Güvenlik / mahremiyet
* Uygulama kilidi: 4 haneli PIN. v2 kayıt PBKDF2-SHA256 (100.000 tur, tuz); eski 16 haneli SHA özeti birebir karşılaştırmayla doğrulanıp v2'ye yükseltilir.
* Biyometri kilidi (`bioId`), kilit süresi, başarısız deneme sayacı (`lockFails`, `lockUntil`).
* **Kilit PIN'i ve biyometri kimliği yedek dosyasına ve otomatik kopyalara yazılmaz** (cihaza bağlı).

### 3.5 Yedekleme / geri yükleme
* Manuel yedek: `ilac-takip-backup` biçimi, `version: 2` JSON; içerik `medicines`, `reminders`, `doseLog`, `doseNotes`, `preferences` (kilit alanları hariç), `view.sortKey`.
* Sürüm 1 yedekleri okunabilir (yalnız ilaç listesi).
* Geri yükleme: doğrulama → **bölüm bazlı önizleme + onay** (S4) → **tam kopya** (S5) → atomik yazma (hata hâlinde tam geri alma).
* Cihaz içi otomatik kopya geçmişi: `ilac-takip-snapshots-v1`, son **10** kopya, sabitlenebilir (pinned), geçmiş ekranından geri yüklenebilir.
* Son yedek bilgisi (`ilac-takip-last-backup-v1`) durum satırında gösterilir.

### 3.6 Kaldırılan özellikler (bilinçli)
* **Android ana ekran widget'ı tamamen kaldırıldı** (PR #126, merge `d56b8ac`, 2026-12-30). Widget dosyaları, XML'leri, Kotlin testleri ve ilgili JS testleri depodan silindi.
* OCR / görsel ekleme akışı kaldırıldı (kullanıcı kararı).

---

## 4. Teknik mimari ve önemli dosyalar

| Dosya | Rol |
|---|---|
| `index.html` | Tek sayfa; tüm diyaloglar, kartlar, formlar |
| `common.js` | Ortak yardımcılar (biçimlendirme, DOM yardımcıları, modül temeli) |
| `settings.js` | `settings` durumu, `SETTINGS_STORE`, `persistSettings`, normalizasyon |
| `theme.js` | Tema (sistem/açık/koyu), `applyTheme` |
| `lock.js` | PIN/biyometri kilidi, PBKDF2, kilit ekranı |
| `reminders.js` | Hatırlatıcı deposu, doz geçmişi (`REMINDER_LOG_STORE`), limitler, alarm eşitleme |
| `app.js` | Uygulamanın tamamı: ilaç listesi, form, arşiv, yedek/geri yükleme, kopya geçmişi, bildirimler |
| `style.css` | Tema değişkenleri, kart düzeni, mobil kırılımlar |
| `test/*.test.cjs` | jsdom davranış testleri (25 dosya) + `boot.cjs` ortak harness |
| `scripts/build-web.mjs` | PWA build (Pages) |
| `android/` | Capacitor Android kabuğu (MainActivity, SaveFilePlugin, alarm eklentisi) |
| `.github/workflows/` | `validate.yml` (PWA doğrulama), `android.yml` (debug APK), `android-release.yml` (imzalı release) |
| `tools/set-version.mjs` | Sürüm numarası tutarlılığı (`--check`) |

**Önemli `app.js` fonksiyonları (geri yükleme hattı):**
`validateBackup` → `validateBackupExtras` → `rebaseRestoredStock` → `buildRestorePlan` / `restorePlanLines` / `restorePlanPreferenceLines` → `pushRestoreSnapshot` (S5 tam kopya) → atomik payload yazımı (`STORE`, `REMINDER_STORE`, `REMINDER_LOG_STORE`, `DOSE_NOTE_STORE`, `SETTINGS_STORE`, `SORT_STORE`) → `refreshAfterRestore`.
Kopya geçmişi: `readSnapshots` / `writeSnapshots` / `snapshotPruneIndex` / `trimSnapshots` / `persistSnapshots` / `pushSnapshot` / `pushRestoreSnapshot` / `snapshotSchemaOf` / `snapshotSectionsOk` / `renderSnapshots` / `restoreSnapshot`.

---

## 5. Veritabanı ve veri saklama yapısı

Sunucu/veritabanı **yok**. Tüm anahtarlar `localStorage` içinde (anahtar adları sabittir, değiştirilirse kullanıcı verisi "kaybolmuş" görünür):

| Anahtar | İçerik | Not |
|---|---|---|
| `ilac-hatirlatici-v1` | İlaç listesi | `normalizeMedicine` ile normalize edilir |
| `ilac-hatirlatici-alerts-v1` | Uyarı bayrağı | Başarılı geri yüklemede temizlenir |
| `ilac-takip-settings-v1` | Tercihler + kilit alanları | Yedeğe/kopyaya kilit alanları **girmez** |
| `ilac-takip-reminders-v1` | Hatırlatıcılar | `normalizeReminder` ile normalize edilir |
| `ilac-takip-reminder-log-v1` | Doz geçmişi (`reminderId\|zaman` → true) | Canlı limit `REMINDER_LOG_LIMIT` |
| `ilac-takip-dose-notes-v1` | Doz notları | Anahtar biçimi geçmişle aynı |
| `ilac-takip-snapshots-v1` | Otomatik kopya geçmişi | Şema 1 = yalnız ilaçlar, şema 2 = tam kopya (S5), `pinned` desteği |
| `ilac-takip-sort-v1` | Seçili sıralama | Ham dize olarak yazılır (`actualEnd` vb.) |
| `ilac-takip-last-backup-v1` | Son yedek bilgisi | Biçim + boyut + zaman |

**Kopya şeması (S5, `schema: 2`, `kind: "restore"`):**
```json
{ "at": "...", "schema": 2, "kind": "restore",
  "medicines": [...], "reminders": [...], "doseLog": {...},
  "doseNotes": {...}, "preferences": {...}, "view": { "sortKey": "name" } }
```
`snapshotSchemaOf()` tek okuma noktası: `schema === 2` → 2; aksi → 1 (yalnız ilaçlar); `medicines` dizi değilse → 0.

---

## 6. Android uygulaması, APK ve sürüm bilgileri

| Alan | Değer | Doğrulama |
|---|---|---|
| Uygulama adı | İlaç Takip | `index.html` / `android` kaynak |
| `applicationId` | `com.ozzkkk.ilactakip` | `android/app/build.gradle:37` |
| `versionName` | `2026.12.25.62` | `package.json` + `tools/set-version.mjs --check` |
| `versionCode` | `appVersionCode` = yıl×1e6 + ay×1e4 + gün×100 + sıra (→ `2026122562`) | `build.gradle` açıklaması; hesaplama türetilmiştir, **Play Console'da ayrıca doğrulanmadı** |
| İmza | `signingConfigs.release`, `keystore.properties` üzerinden (depo dışında) | `build.gradle:28,49-52` |
| Debug imza anahtarı | **Depodan kaldırıldı** (`android/app/ilactakip-debug.p12` silindi, PR #127 `66593e2`) | `git show` ile doğrulandı |
| Sistem yedeği | `allowBackup="false"` | `AndroidManifest.xml` |
| Debug APK | `android.yml` → artifact `ilac-takip-debug-apk` | en son **3.896.349 bayt** (`d2c92fb`, run `53208812000`, digest `sha256:fe1e85cd…37b9`) |
| Release | `android-release.yml` | son çalıştırma kaydı bu dosyada yok; **doğrulanmadı** |

### 6.1 Üzerine kurulum (upgrade) uyumluluğu — 2027-01-02 doğrulaması

| Kontrol | Sonuç | Kanıt türü |
|---|---|---|
| `applicationId` değişmedi | `com.ozzkkk.ilactakip` (`d2c92fb`) | kaynak (`build.gradle:37`) |
| `versionName` | `2026.12.25.62` | `version.json` + `set-version --check` |
| `versionCode` | `2026122562` (türetilmiş) | `build.gradle:40` + CI adımı "Sürüm bilgisini doğrula" |
| Debug imza anahtarı | Depoda **yok**; AGP'nin runner'da ürettiği standart debug keystore kullanılıyor (PR #127 `66593e2` ile depodaki `ilactakip-debug.p12` silindi) | kaynak + workflow yorumu |
| Önceki CI APK'sı üzerine kurulum | **Doğrulanmadı** — sandbox ağ allowlist'i artifact/log indirmeye izin vermiyor (blob storage + results-receiver engelli) | engel kaydı |
| Yayınlanmış release APK'ları üzerine kurulum | **Riskli/engelli:** yayınlanan `apk-2026.12.25.63` … `.67` sürümleri `versionCode` 2026122563–2026122567 taşır; mevcut derleme **2026122562** → Android `INSTALL_FAILED_VERSION_DOWNGRADE` verir | GitHub release tag'leri + workflow sürüm adımı |
| Release imzası | `signingConfigs.release` yalnız `ILAC_KEYSTORE_FILE` / `android/keystore.properties` varsa devreye girer; depoda anahtar yok | kaynak |

**Sonuç:** yeni debug APK, **aynı `applicationId`** ile üretiliyor; ancak (a) her CI derlemesi kendi debug keystore'unu ürettiği için **imza parmak izinin önceki derlemeyle aynı olduğu ölçülmedi**, (b) mevcut sürüm numarası yayınlanmış test APK'larından **düşük**. Bu nedenle cihazda eski bir test APK'sı kuruluysa **önce kaldırıp sonra kurmak** gerekir. Bu, cihazda test edilmedi — kaynak/GitHub kanıtına dayalı çıkarımdır.

**APK doğrulama kuralı:** her APK üretiminde sürüm, `applicationId`, `versionCode`, imza uyumu ve CI sonucu bu bölüme işlenir. Fiziksel cihazda üzerine kurulum (güncelleme) testi **yapılmadı** — "üzerine güncelleme çalışıyor" iddiası doğrulanmamış sayılır.

---

## 7. Widget özellikleri ve bilinen sorunları (TARİHSEL — widget kaldırıldı)

Widget çalışmaları **2026-12-30'da sonlandırıldı**:

* PR #119 (görsel iyileştirmeler) ve PR #121 (gerçek yeniden boyutlandırma, 3 kart tek satır) **birleştirilmeden kapatıldı** (2026-12-30T17:10 UTC).
* PR #126 "Remove Android home-screen widget" **birleştirildi** (`d56b8ac`, 2026-12-30T22:38Z). Widget Kotlin dosyaları, `res/layout|drawable|xml` kaynakları, `WidgetSnapshotPolicyTest.kt`, `test/widget-privacy.test.cjs`, `test/widget-sync.test.cjs` silindi; `MainActivity` ve manifest temizlendi.
* Widget issue'ları (#115, #117, #120, #122, #123, #124, #125) hâlâ **OPEN** duruyor; teknik olarak karşılığı kalmadı. Kapatma kararı **kullanıcıya aittir** (agent kapatmaz).

**Tarihsel teknik bulgular (arşiv, artık kodda yok):** 178dp/186dp tutarsızlığı, `minResizeHeight=150`/`WidgetSizePolicy` eşik uyumu, `OPTION_APPWIDGET_SIZES` (Android 12+) desteği, Samsung One UI'da boyutlandırma ve üç kartın tek satırda kalması. Bunlar hiçbir zaman fiziksel cihazda doğrulanmadı; `targetCellHeight=1` değişikliği kanıt yokluğu nedeniyle **hiç yapılmadı**.

---

## 8. Tamamlanmış PR ve issue geçmişi

### 8.1 Faz 4 — Veri güvenliği ve yedekleme (Issue #129 bulguları)

| Görev | Issue | PR | Merge commit | Durum |
|---|---|---|---|---|
| S1 — Eski tarihli yedekte stok toplu düşmesi | #129 (bulgu) | #130 | `bac1a26` | ✅ Birleştirildi |
| S2 — Doz geçmişi kırpılması / yanlış sayı | #133 | #134 | `0fdf20a` | ✅ Birleştirildi (issue otomatik kapandı) |
| S3 — Yedekte alan ve referans doğrulaması | #135 | #136 | `6c21dad` | ✅ Birleştirildi (issue otomatik kapandı) |
| S4 — Bölüm bazlı önizleme ve onay | #137 | #138 | `bf81fb4` | ✅ Birleştirildi (issue otomatik kapandı) |
| S5 — Geri yükleme öncesi otomatik tam kopya | #139 | #140 | **`4775455`** | ✅ Birleştirildi (2027-01-02T05:59:58Z, 18 commit); Issue #139 kapandı |

### 8.2 Diğer birleştirilmiş PR'lar (son dönem)

| PR | Merge commit | Tarih | Konu |
|---|---|---|---|
| #140 | `4775455` | 2027-01-02 | **S5**: geri yükleme öncesi otomatik tam kopya + atomik tercih/sıra yazımı (18 commit) |
| #126 | `d56b8ac` | 2026-12-30 | Android ana ekran widget'ının kaldırılması |
| #127 | `66593e2` | 2026-12-31 | Debug imzalama anahtarının depodan kaldırılması |
| #128 | `6a0f65e` | 2027-01-01 | Doz denetimi: stok bitişi, form doğrulaması, arşiv/silme, geçmiş tutarlılığı |
| #111–#118 | `e729519`…`46b0ee6` | 2026-12-28/29 | Widget altyapısı ve tasarımı (sonradan kaldırıldı) |
| #63–#110 | — | 2026-12-26/28 | Alarm çekirdeği, hatırlatıcı turleri, modül ayrımı, kilit ekranı, APK imzası, bildirim gizliliği, splash düzeltmeleri |

Önceki oturumlarda tamamlanan issue'lar (#64–#98 aralığı, #115–#125 widget issue'ları hariç) kapalıdır; ayrıntı GitHub'da.

### 8.3 Birleştirilmeden kapatılan PR'lar

| PR | Kapanma | Konu |
|---|---|---|
| #119 | 2026-12-30T17:10:07Z | Widget görsel iyileştirmeler (head `2746706`) |
| #121 | 2026-12-30T17:10:05Z | Widget yeniden boyutlandırma + kompakt "Sıradaki İlaç" (head `ef52a17`) |
| #108 | 2026-12-28T21:26:29Z | Splash/WebView geçişi (yerine #109 birleştirildi) |

---

## 9. Açık PR ve issue listesi (2027-01-01 doğrulaması)

### 9.1 Açık PR
| PR | Dal → hedef | Head | Durum | Not |
|---|---|---|---|---|
| — | — | — | **Açık PR yok** | #140 `4775455` ile birleşti (2027-01-02T05:59:58Z). Dokümantasyon PR'ı bu dosyayla birlikte açılır. |

PR #140 commit'leri: `5c3e53c` (S5 kod), `9ce7ff1` (S5 test), `daf79f1` (inceleme düzeltmeleri), `8c744ec` (testleri), `7fb6673` (atomik tercih/sıra), `5f23426` (testleri) + kullanıcı oturumunda eklenen 12 commit: `cc88467`, `9a91ae7`, `d9337b9`, `a45c424`, `484a55d`, `35b9060`, `5c11ead`, `85e7c7b`, `4f76ded`, `d52e565`, `7d2abfa`, `d2c92fb` (eski kopya için de tam güvenlik kopyası, eksik geri alma (rollback) durumunun güvenli ele alınması ve testleri).

### 9.2 Açık issue'lar
| Issue | Başlık | Durum / not |
|---|---|---|
| #139 | Faz 4 / S5 — geri yükleme öncesi otomatik tam snapshot | PR #140 açık; kapanış PR birleşince olur |
| #132 | Faz 4 — geri yükleme sonrası bellek tazeleme raporu | Düzeltme `refreshAfterRestore` ile yapıldı, rapor issue açık |
| #131 | Faz 4 — S1 düzeltme raporu | Düzeltme birleşti (#130), rapor issue açık |
| #129 | Faz 4 — veri güvenliği ve yedekleme denetim raporu | S1–S5 bitti, **S6–S13 bekliyor** |
| #115, #117, #120, #122, #123, #124, #125 | Widget konuları | Widget kaldırıldı; issue'lar kullanıcı kararıyla kapatılmalı |

---

## 10. Bekleyen geliştirmeler

1. **S5'in tamamlanması:** PR #140 incelemesi + kullanıcı onayıyla birleştirme (agent kendi başına birleştirmez).
2. **Faz 4 / S6–S13** (Issue #129’daki bulgular):
   * **S6** — Otomatik yedeğin cihaz içi ve dar kapsamlı olması (dışa aktarma hatırlatıcısı, kopyalara hatırlatıcı/tercih eklenmesi).
   * **S7** — Kota dolduğunda doz geçmişinin sessizce kaybolması (`writeReminderLog` boş `catch`).
   * **S8** — Yedek dosyasının düz metin olması (isteğe bağlı şifreleme/uyarı).
   * **S9** — `localStorage` şifrelenmiyor; PIN yalnız arayüz kapısı.
   * **S10** — Yedek ile içe aktarma arasında "birleştir" akışının olmaması.
   * **S11** — Otomatik kopya imzasının bazı alanları yok sayması.
   * **S12** — Güncelleme sonrası veri korunuyor (doğrulandı, bilgi maddesi).
   * **S13** — CSP yok (bilgi maddesi).
3. **Widget issue'larının kapatılması** (yalnız kullanıcı kararı).
4. **Cihaz üstü doğrulama** listesi: APK'yı mevcut kurulumun üzerine güncelleme, alarmın uygulama kapalıyken çalması, kilit ekranı görünümü — bunlar fiziksel cihazda **doğrulanmadı**.

---

## 11. Bilinen hatalar ve teknik borçlar

| # | Konu | Durum / kanıt |
|---|---|---|
| 1 | Kota dolduğunda `writeReminderLog` hatayı yutuyor (S7) | Açık — kod hâlâ boş `catch` |
| 2 | Yedek dosyası düz metin (S8) | Açık, tasarım kararı bekliyor |
| 3 | `localStorage` şifrelenmiyor, PIN yalnız UI kapısı (S9) | Açık (bilinçli sınır) |
| 4 | Otomatik kopya imzası bazı ilaç alanlarını yok sayıyor (S11) | Açık |
| 5 | CSP başlığı yok (S13) | Açık |
| 6 | S5: çift hata (ileri + geri yazma birlikte kotaya takılırsa) geri alma yapılamaz | Kabul edilen sınır; güvenlik kopyası geçmişte kalır (PR #140 raporu) |
| 7 | S5: `ALERT_STORE` temizliği atomik küme dışında | Veri riski yok (yalnız uyarı bayrağı) |
| 8 | S5: kota kurtarma yolunda en eski "geri yükleme öncesi" kopyası atılabilir (en yenisi korunur) | Kabul edilen sınır |
| 9 | Hata enjeksiyonu testleri jsdom prototip yamasıyla yapılıyor; gerçek WebView `QuotaExceededError` davranışı birebir aynı değil | Kanıt türü sınırı |
| 10 | `versionCode` formülü türetilmiş; Play Console değeri doğrulanmadı | Doğrulanmalı |
| 11 | Mevcut `versionCode` (2026122562) yayınlanmış test APK'larından (2026122563–67) **düşük** → eski APK üzerine kurulum downgrade hatası verir | GitHub release/version.json karşılaştırması |
| 12 | PR #127'den beri debug imzası her CI derlemesinde yeniden üretiliyor; sürümler arası imza sürekliliği **ölçülmedi** (artifact/log indirme sandbox'ta engelli) | Yeniden doğrulanmalı |

---

## 12. Test ve CI durumu

### 12.1 Test komutları ve kapsam
* `npm test` — 25 test dosyası sırayla çalışır (stock, device, native, settings, reminder, alarm-native, menu, history, theme, structure, store, backup-file, alarm-permission, alarm-ring, ui-fold, today-stats, snooze-take, android-lockscreen-update, medicine-menu, alarm-reliability, data-security, filter-import, notification-privacy, structure-modules, release-readiness).
* `node test/device.test.cjs` — cihaz davranışları (kopya geçmişi, sekmeler arası senkron, bildirim diyaloğu, S5 blokları).
* `node test/data-security.test.cjs` — kaynak biçimli güvenlik kontrolleri.
* `node tools/set-version.mjs --check` — sürüm tutarlılığı.
* jsdom gerekli: `npm install --no-save jsdom@26` (sandbox'ta `node_modules` kalıcı değil).

### 12.2 Son ölçülen sonuçlar (SHA'ya bağlı)

| Tarih/SHA | Komut | Sonuç |
|---|---|---|
| **`4775455` (`main` = merge commit)** | `npm test` | **1570 PASS / 0 FAIL** |
| `4775455` (`main`) | `node test/device.test.cjs` | **243/243** |
| `4775455` (`main`) | `node test/data-security.test.cjs` | **55/55** |
| `4775455` (`main`) | `set-version --check` | `2026.12.25.62` tutarlı |
| `d2c92fb` (PR #140 head) | `npm test` | **1570 PASS / 0 FAIL** |
| `d2c92fb` | `node test/device.test.cjs` | **243/243** |
| `d2c92fb` | `node test/data-security.test.cjs` | **55/55** |
| `d2c92fb` | `set-version --check` | `2026.12.25.62` tutarlı |
| `5f23426` | `npm test` | **1555 PASS / 0 FAIL** |
| `5f23426` | `node test/device.test.cjs` | **230/230** |
| `5f23426` | `node test/data-security.test.cjs` | **53/53** |
| `5f23426` | `set-version --check` | `2026.12.25.62` tutarlı |
| `8c744ec` | `npm test` | 1539 PASS / 0 FAIL |
| `9ce7ff1` | `npm test` | 1528 PASS / 0 FAIL |

> `main` artık `4775455`; tam test sayısı bu dosya yazılırken **ölçüldü** (yukarıdaki tablo). Önceki `bf81fb4` için CI `validate` run `53139155147` başarılıydı.

### 12.3 Son workflow'lar (GitHub `gh run list`)

| Run | Workflow | SHA | Sonuç | Tarih |
|---|---|---|---|---|
| `53208812000` | Build Android APK | `d2c92fb` | ✅ success (APK 3.896.349 B) | 2027-01-01T22:23Z |
| `53208301611` | Validate İlaç Takip PWA | `d2c92fb` | ✅ success | 2027-01-01T22:19Z |
| `53208150236` | Validate İlaç Takip PWA | `7d2abfa` | ❌ failure (ara commit; sonraki commit'te düzeltildi) | 2027-01-01T22:16Z |
| `53205704169` | Validate İlaç Takip PWA | `5f23426` | ✅ success | 2027-01-01T21:57Z |
| `53205701715` | Build Android APK | `5f23426` | ✅ success (APK 3.895.653 B) | 2027-01-01T21:57Z |
| `53162676983` | Build Android APK | `8c744ec` | ✅ success (3.894.937 B) | 2027-01-01T16:01Z |
| `53162539393` | Validate PWA | `8c744ec` | ✅ success | 2027-01-01T16:00Z |
| `53139828632` | Build Android APK | `9ce7ff1` | ✅ success (3.894.212 B) | 2027-01-01T12:40Z |
| `53139155147` | Validate PWA | `bf81fb4` | ✅ success (main push) | 2027-01-01T12:34Z |
| `53139153708` | pages-build-deployment | `bf81fb4` | ✅ success | 2027-01-01T12:34Z |

---

## 13. En son çalışmanın ayrıntıları (S5 — PR #140)

**Amaç:** Dosyadan geri yükleme onaylandıktan hemen sonra, hiçbir anahtar değişmeden cihazdaki tüm kullanıcı verisinin otomatik kopyasını almak (Issue #139).

**Uygulanan tasarım:**
* Kopya şeması `schema: 2`, `kind: "restore"`; bölümler: ilaçlar, hatırlatıcılar, doz geçmişi, doz notları, tercihler (kilit alanları hariç), liste sırası.
* `restoreBackupFile()`: onay → `pushRestoreSnapshot()` (kopya yazılamazsa **restore hiç başlamaz**) → doğrulanmış plan → **altı anahtarlı atomik yazma** → `refreshAfterRestore()`.
* `restoreSnapshot()` (geçmiş listesi): şema 2 için tam kopya, bozuk kopya reddi (`snapshotSectionsOk`), aynı altı anahtarlı atomik yazma.
* Budama: sabitlenmemiş otomatik kopyalar → birden fazla restore kopyası varsa en eskisi; en yeni restore kopyası ve pinned kopyalar korunur.
* Liste satırı: tarih/saat + `N ilaç, N hatırlatıcı, N doz kaydı, N not` + `· Geri yükleme öncesi otomatik kopya`.

**İnceleme turlarında bulunan ve düzeltilen sorunlar:**
1. Geçmiş listesinden şema 2 kopyası geri yüklerken geri alma noktası yalnız ilaçları kapsıyordu (veri kaybı riski) → tam kopya.
2. Bozuk şema 2 kopyası (`reminders` dizi değil) `TypeError` ile yarıda kesiliyordu → ön doğrulama + açık mesaj.
3. Kopya bellekten kuruluyordu, atomik geri alma depodan → kopya artık depo hâlinin aynası (`snapshotStoredList`).
4. `SETTINGS_STORE`/`SORT_STORE` atomik kümenin dışındaydı (dosya yolunda da) → altı anahtarlı tek atomik blok; yazma sonrası ikinci yazma yok.

**Devam (kullanıcı oturumu):** PR #140'a 12 commit daha eklendi (`cc88467`…`d2c92fb`): şema 1 kopyaları için de tam güvenlik kopyası, geri alma tamamlanamadığında `restorePreviousValues` ile hangi anahtarların geri yazılamadığının tespiti, bellek/depo uzlaştırması (`reconcileRestoreMemoryFromStorage`) ve kullanıcıya kopyadan kurtarma talimatı veren `restoreRollbackFailureMessage`. Bu commit'ler bu oturumda yazılmadı; GitHub'dan doğrulandı ve testleri (1570 PASS) bu oturumda yeniden ölçüldü.

**Kapsam dışı bırakılanlar:** S6–S13, PR #119, PR #121.

---

## 14. Bir sonraki yapılacak iş

1. **Dokümantasyon PR'ı:** bu dosya + `AGENTS.md` için ayrı PR açıldı; birleştirme **kullanıcıya ait**. (PR #140 zaten `4775455` ile birleşti.)
2. **Sıradaki faz:** Issue #129 bulgularından **S6/S7** (otomatik yedek kapsamı ve kota hatalarının sessiz yutulması) — yeni görev issue'su kullanıcı tarafından açılır veya istenir.
3. **Widget issue'larının temizliği:** kullanıcı kararı bekliyor (#115, #117, #120, #122, #123, #124, #125).
4. **Cihaz doğrulaması:** APK'yı mevcut kurulumun üzerine güncelleme, uygulama kapalıyken alarm, kilit ekranı.

---

## 15. Kronolojik değişiklik günlüğü

> Kayıtlar yeniden eskiye değil, **eskiden yeniye** tutulur ve silinmez. Tarihler GitHub UTC damgalarıdır.

| Tarih (UTC) | Commit / PR | Değişen dosyalar | Açıklama | Neden | Test / CI | Açık kalan |
|---|---|---|---|---|---|---|
| 2026-12-26 | #63 `5e24f95` … #98 `1387bc7` | alarm/native/modüller | Alarm çekirdeği, hatırlatıcı turleri, modül ayrımı (`common.js`), bildirim gizliliği, PDF/Excel metin katmanı, karekod | Kullanıcı istekleri + inceleme raporları | Dönem CI'ları başarılı (ayrıntı GitHub) | — |
| 2026-12-27 | #72 `ae6d05c` … #87 `43d2749` | `app.js`, `index.html`, `android/` | Alarm kuyruğu/erteleme, kilit ekranı alarmı, sabit APK imzası, kart menüsü, geçmiş takvimi | Kullanıcı istekleri | Dönem testleri başarılı | — |
| 2026-12-28 | #99–#110 (`1387bc7`…`36853aa`) | `app.js`, `common.js`, `settings.js`, `theme.js`, `lock.js`, `reminders.js`, `android/` | Kod temizliği, PBKDF2 PIN, atomik geri yükleme, yedek sabitleme, splash düzeltmeleri, test güncellemeleri | Inceleme raporları | `npm test` dönem sonu yeşil | — |
| 2026-12-28 22:44 | #111 `e729519` | `android/`, `test/` | Widget teknik altyapısı | Widget isteği | CI başarılı | Fiziksel cihaz doğrulanmadı |
| 2026-12-29 00:20–07:04 | #112 `70c7407`, #113 `ac718c7`, #114 `692c93f`, #116 `5e7227a`, #118 `46b0ee6` | `android/`, `app.js`, `test/` | Widget veri bağlantısı, gizlilik, APK paket doğrulaması, görsel iyileştirme, "Bugün" özeti | Widget istekleri | Run `52469050725`, `52469039062` başarılı | Boyutlandırma çözülmedi |
| 2026-12-30 17:10 | #119, #121 kapatıldı | — | Widget görsel/boyut PR'ları birleştirilmeden kapatıldı | Kullanıcı kararı | — | Widget sorunları açık kaldı |
| 2026-12-30 22:38 | #126 `d56b8ac` | `android/`, `test/`, `index.html` | **Widget tamamen kaldırıldı** | Bakım maliyeti + çözülmeyen launcher sorunları | CI yeşil | Widget issue'ları açık |
| 2026-12-31 20:59 | #127 `66593e2` | `android/app/ilactakip-debug.p12`, `.gitignore` | Debug imza anahtarı depodan kaldırıldı | Güvenlik | CI yeşil | Release anahtarı depo dışında |
| 2027-01-01 09:01 | #128 `6a0f65e` | `app.js`, `test/` | Doz denetimi: stok bitişi, form doğrulaması, arşiv/silme, geçmiş tutarlılığı | Kod denetimi | CI yeşil | — |
| 2027-01-01 09:20 | Issue #129 | — | Faz 4 veri güvenliği denetim raporu (S1–S13) | Kullanıcı talebi | Salt okunur | S1–S13 |
| 2027-01-01 09:35 | Issue #131 | — | S1 düzeltme raporu | — | — | — |
| 2027-01-01 09:56 | Issue #132 | — | Geri yükleme sonrası bellek tazeleme raporu | — | — | — |
| 2027-01-01 10:08 | #130 `bac1a26` | `app.js`, `test/` | **S1**: eski tarihli yedekte stok toplu düşmesi düzeltildi (`rebaseRestoredStock`) | Issue #129 S1 | `npm test` yeşil | — |
| 2027-01-01 11:59 | #134 `0fdf20a` | `app.js`, `test/` | **S2**: doz geçmişi kırpılması kaldırıldı, mesaj depoda kalan sayıyı bildiriyor | Issue #133 | `npm test` yeşil | — |
| 2027-01-01 12:18 | #136 `6c21dad` | `app.js`, `test/` | **S3**: alan ve referans doğrulaması (tarih, çapraz kontrol, eşleşmeyen uyarısı) | Issue #135 | `npm test` yeşil | — |
| 2027-01-01 12:34 | #138 `bf81fb4` | `app.js`, `test/` | **S4**: bölüm bazlı önizleme + onay (eksik/boş/dolu ayrımı) | Issue #137 | `npm test`, APK run `53138267843` (3.892.615 B) | — |
| 2027-01-01 12:40–16:01 | PR #140 `5c3e53c`, `9ce7ff1`, `daf79f1`, `8c744ec` | `app.js`, `test/device.test.cjs`, `test/data-security.test.cjs` | **S5**: tam kopya şeması, geçmiş etiketi, atomik çok anahtarlı restore; inceleme düzeltmeleri (tam geri alma noktası, bozuk kopya reddi, depo-aynalı kopya) | Issue #139 | `npm test` 1539/1528 PASS; APK run `53162676983` (3.894.937 B) | PR birleştirilmedi |
| 2027-01-01 21:57 | PR #140 `7fb6673`, `5f23426` | `app.js`, `test/` | **S5 atomiklik**: `SETTINGS_STORE` + `SORT_STORE` atomik kümeye alındı; kilit/biyometri cihazda kalıyor | İnceleme bulgusu | `npm test` **1555 PASS**; device 230, data-security 53; APK run `53205701715` (3.895.653 B) | PR birleştirilmedi |
| 2027-01-02 01:12–01:18 (+03) | PR #140 `cc88467` … `d2c92fb` (12 commit) | `app.js`, `test/device.test.cjs`, `test/data-security.test.cjs` | S5 devamı: eski (şema 1) kopya geri yüklemesinde de tam güvenlik kopyası; eksik/başarısız geri alma durumunun tespiti (`restorePreviousValues`, `reconcileRestoreMemoryFromStorage`, `restoreRollbackFailureMessage`) ve testleri | Kullanıcı oturumu (inceleme bulguları) | validate `53208301611` ✅; `npm test` 1570, device 243, data-security 55 | PR birleştirilmedi |
| 2027-01-01 22:23–22:26 (UTC) | — (kod değişikliği yok) | — | **APK doğrulaması:** `android.yml` elle tetiklendi (`d2c92fb`), run `53208812000` success, artifact `ilac-takip-debug-apk` 3.896.349 B (digest `sha256:fe1e85cd…37b9`); `applicationId`/`versionName`/`versionCode` değişmedi; üzerine kurulum **doğrulanmadı** (artifact/log indirme engelli) | Kullanıcı talebi | validate `53208301611` ✅ | Downgrade + imza riski (bkz. 6.1, 11) |
| 2027-01-02 05:59 (UTC) | **PR #140 birleşti → `4775455`** | `main` (18 commit içeriği) | S5 tamamlandı: tam güvenlik kopyası, atomik altı anahtar, bozuk kopya reddi, rollback güvenliği; Issue #139 otomatik kapandı | Kullanıcı onayı (merge talebi) | `main` üzerinde `npm test` **1570 PASS** (bu oturumda ölçüldü); APK doğrulaması run `53208812000` | Dokümantasyon PR'ı bekliyor |
| 2027-01-02 06:10 (UTC) | Dokümantasyon PR'ı | `ILAC_TAKIP_PROJE_DURUMU.md`, `AGENTS.md` | Kalıcı devir dosyası v3.0 (S5 birleşmiş hâli, §6.1 APK/üzerine-kurulum, test/CI tabloları, risk 11–12, kronolojik günlük) + kalıcı Arena talimatı | Kullanıcı talebi | Kod değişikliği yok; `npm test` 1570 PASS (bilgi amaçlı) | Birleştirme kullanıcıya ait |
| 2027-01-01 (bu dosya) | Dokümantasyon PR'ı | `ILAC_TAKIP_PROJE_DURUMU.md`, `AGENTS.md` | Kalıcı proje hafızası + Arena talimat dosyası | Kullanıcı talebi | Doküman (test etkisi yok) | PR numarası/SHA PR açıldığında işlenir |

---

## 16. Yeni sohbet için devam talimatı

1. Bu dosyayı baştan sona oku (`ILAC_TAKIP_PROJE_DURUMU.md`) ve `AGENTS.md` kurallarını uygula.
2. GitHub'dan **gerçek** durumu doğrula: `git ls-remote origin refs/heads/main`, `gh pr list --state open`, `gh issue list --state open`, `gh run list --limit 10`.
3. Dosyadaki kayıtlarla çelişki varsa GitHub'ı esas al ve dosyayı düzelt (eski kayıtları silme).
4. Açık PR #140 durumunu kontrol et: birleştirilmediyse **kendiliğinden birleştirme**; kullanıcı onayı bekle.
5. Yeni görev verildiğinde: kapsamı daralt, mevcut özellikleri bozmayacak şekilde çalış, `npm test` + `node test/device.test.cjs` + `node test/data-security.test.cjs` + `node tools/set-version.mjs --check` çalıştır, APK için `gh workflow run android.yml --ref <dal>` kullan.
6. `applicationId`, imza anahtarı ve `versionCode` davranışını kullanıcı istemedikçe değiştirme.
7. Her anlamlı adımdan sonra bu dosyanın 15. bölümüne satır ekle.

**Yeni sohbete yazılacak mesaj:**

> İlaç Takip projesine `ILAC_TAKIP_PROJE_DURUMU.md` ve `AGENTS.md` dosyalarındaki bilgilerden devam edelim. Önce iki dosyayı oku, sonra GitHub'daki güncel durumu (main SHA, açık PR'lar, issue'lar, son workflow'lar) doğrula ve bana yalnızca doğrulanmış durumu + sıradaki adımı bildir. PR #140 açıksa birleştirme; kullanıcı onayı olmadan hiçbir PR'ı birleştirme/kapatma, main'e doğrudan push yapma.
