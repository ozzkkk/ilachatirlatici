# Widget dış boyutu teşhis raporu — `minHeight` / `minResizeHeight` / One UI hücre ızgarası

**Sürüm:** `2026.12.25.66` (kod `8ac6a02`, doküman `0f6b174`) · **Dal:** `arena/bb472fd1-ilachatirlatici` · **PR:** #121
**Kapsam:** yalnız widget'ın **dış** boyutu. **Bu turda kod/XML/test değişikliği yapılmadı.**
**Girdi:** kullanıcının cihaz gözlemi (APK `.66`): *"içerik ortalandı, dış boyut ve küçülebilir minimum değişmedi."*

> Rapordaki tüm sayısal çıkarımlar **kullanıcının bildirdiği iki ölçüme** dayanır: varsayılan çerçeve **294 × 340dp**, dikey en küçükte **180 × 220dp**, içerik **≈125–150dp**. Bu ölçümler **eski APK**'dan alınmıştır (bkz. §5); fiziksel test bu ortamda yapılmamıştır, ölçüm uydurulmamıştır.

---

## 0. Özet (tek paragraf)

Widget'ın dış boyutunu **bizim layout'umuz değil, launcher'ın hücre sayısı** belirliyor. AOSP formülü ve bildirilen iki ölçüm birlikte çözüldüğünde hücre yüksekliği **≈113dp** çıkıyor; bu ızgarada `minHeight=220dp` → **3 satır** (~340dp, bildirilen varsayılan çerçeveyle birebir), `minResizeHeight=150dp` → **2 satır** (~220dp, bildirilen en küçük boyla birebir). Yani widget **3 satırda doğuyor, elle 2 satıra kadar küçülebiliyor, 1 satıra inemiyor** — ve 1 satır (~97dp) içeriğe (135dp) sığmadığı için bu doğru davranış. Dış boyutu gerçekten küçültmenin tek tutarlı yolu **`minHeight`'ı bu ızgarada 2 satıra yuvarlanacak değere (≈200dp) indirmek**; `minResizeHeight`'ı düşürmek 1 satıra izin verip **kırpma** üretir, `gravity` ise tanımı gereği yalnızca içeriği ortalar. **Tur 57'de onay üzerine `minHeight` 200dp yapıldı — bkz. §8.**

---

## 1. `minWidth` / `minHeight` / `minResize*` / `targetCell*` / `resizeMode` nerede tanımlı, gerçek etkisi ne?

### 1.1 Tanım yerleri

| Öğe | Dosya : satır | Değer |
|---|---|---|
| `minWidth` | `android/app/src/main/res/xml/medicine_widget_info.xml` (`android:minWidth`) | `180dp` |
| `minHeight` | `…/medicine_widget_info.xml` (`android:minHeight`) | **`200dp`** (Tur 57; önce `220dp`) |
| `minResizeWidth` | `…/medicine_widget_info.xml` (`android:minResizeWidth`) | `178dp` |
| `minResizeHeight` | `…/medicine_widget_info.xml` (`android:minResizeHeight`) | **`150dp`** |
| `resizeMode` | `…/medicine_widget_info.xml` (`android:resizeMode`) | `horizontal\|vertical` |
| `targetCellWidth` / `targetCellHeight` | `…/medicine_widget_info.xml` (`android:targetCell*`) | `3` / `2` |
| `maxResizeWidth/Height` | — | **tanımlı değil** (büyüme sınırsız) |
| Sağlayıcı kaydı + meta-data | `android/app/src/main/AndroidManifest.xml:57-66` | `.widget.MedicineWidgetProvider` → `@xml/medicine_widget_info` |
| Kotlin tek kaynak (XML buradan türetilir) | `WidgetSizePolicy.kt:181` `DEFAULT_WIDTH_DP=180`, `:191` `DEFAULT_HEIGHT_DP=200`, `:158` `MIN_RESIZE_WIDTH_DP`, `:208` `MIN_RESIZE_HEIGHT_DP=150`, `:168-169` `TARGET_COLUMNS=3`/`TARGET_ROWS=2`, `:115` `MAX_FONT_SCALE=1.3` | — |
| İçerik gereksinimi (politika) | `WidgetSizePolicy.requiredHeightDp()` → SHORT **123**, NORMAL **125**, TALL **137** dp (×1.3 yazı ölçeği) | — |

### 1.2 Gerçek etkileri (resmî Android davranışı)

- **`minWidth`/`minHeight`** = widget'ın **varsayılan (ilk yerleşim) boyutu**; launcher bunları *hücreye yuvarlar* ve genelde **en az** bu kadar yer verir. Layout'un ölçüsünü değiştirmez; **hangi hücre sayısına oturacağını** belirler.
- **`minResizeWidth`/`minResizeHeight`** = kullanıcının sürükleyerek inebileceği **alt sınır** (hücreye yuvarlanır). Doküman: *"minResizeWidth/Height `minWidth`/`minHeight`'dan büyükse yok sayılır"* → bizde `150 < 220` ve `178 < 180`, yani **geçerli**.
- **`targetCellWidth`/`targetCellHeight`** (API 31+) = launcher'a "tercih edilen hücre sayısı" ipucu; AOSP'de `min*` yerine kullanılır **ama yalnızca `[minSpan, maxSpan]` aralığına düşerse**.
- **`resizeMode`** = hangi eksende tutamak çıkacağı; `vertical` yok ise dikey küçültme **hiç** yapılamaz.
- **`maxResize*`** tanımlı olmadığından üst sınır ızgaranın tamamı; içerik bantları (SHORT/NORMAL/TALL) büyümeyi karşılıyor.
- Sağlayıcı (`MedicineWidgetProvider.onAppWidgetOptionsChanged` → `applyPlan`) yalnız **padding + textSize** yazar; **boyut/ağırlık yazmaz** (dolayısıyla dış çerçeveye müdahale etmez).

---

## 2. `minResizeHeight = 150dp` neden etkisiz kalıyor? (hücre yuvarlaması)

### 2.1 Doğrulanmış AOSP mekanizması (Launcher3, `main`)

`src/com/android/launcher3/widget/LauncherAppWidgetProviderInfo.java` → `initSpans()`:

```java
// n * cellSize + (n-1) * cellSpacing - widgetPadding = widgetSize  denkleminin çözümü
private int getSpan(int widgetPadding, int widgetSize, int cellSpacing, float cellSize) {
    return Math.max(1, (int) Math.ceil(
            (widgetSize + widgetPadding + cellSpacing) / (cellSize + cellSpacing)));
}

minSpanY = Math.max(minSpanY, getSpanY(widgetPadding, minResizeHeight, borderSpace.y, cellSize.y));
spanY    = Math.max(spanY,    getSpanY(widgetPadding, minHeight,      borderSpace.y, cellSize.y));
...
if (targetCellWidth >= minSpanX && targetCellWidth <= maxSpanX
        && targetCellHeight >= minSpanY && targetCellHeight <= maxSpanY) { spanX = targetCellWidth; spanY = targetCellHeight; }

// minResize > min ise yok say (doküman davranışı)
this.minSpanY = Math.min(spanY, minSpanY);
this.maxSpanY = Math.max(maxSpanY, minSpanY);
```

Kritik üç nokta:
1. dp → hücre dönüşümü **`ceil()`** ile **yukarı** yuvarlanır: eşiğin 1dp üstü bile bir üst satıra atlar.
2. **Varsayılan** boyut `minHeight`'tan, **küçültme alt sınırı** `minResizeHeight`'tan hesaplanır; ikisi **ayrı** hücre sayıları üretebilir.
3. Alt sınır `min(spanY, minSpanY)` ile **varsayılanın üstüne çıkamaz** (küçültme alt sınırı varsayılandan büyükse yok sayılır).

### 2.2 Bildirilen ölçümlerle çözüm (varsayım: `widgetPadding=16dp`, `cellSpacing=8dp`)

İki denklem, tek bilinmeyen (hücre içi yükseklik `c`), tam sayı satır varsayımıyla:

| Ölçüm | Denklem | Sonuç |
|---|---|---|
| varsayılan çerçeve **340dp** | `3c + 2·8 − 16 = 340` | `c ≈ 113.3dp` (3 satır) |
| en küçük çerçeve **220dp** | `2c + 8 − 16 = 220` | `c ≈ 114.0dp` (2 satır) |

İki bağımsız ölçüm **aynı hücre yüksekliğini** veriyor → varsayılan **3 satır**, alt sınır **2 satır**.
Alternatif okumalar (340 = 2 satır → `c≈170`; 340 = 4 satır → `c≈83`) **220dp ile tutarsız** (sırasıyla 154dp ve 158dp verirler). Bu yüzden "3 satır / 2 satır" okuması tek tutarlı çözüm.

Aynı hücreyle (`c = 113.3`, `p = 16`, `s = 8`) `getSpan`:

| Girdi | Hesap | Hücre | Anlamı |
|---|---|---|---|
| `minHeight = 220` | `ceil((220+16+8)/121.3)` = `ceil(2.016)` | **3** | **widget 3 satırda doğuyor** (340dp) |
| `minResizeHeight = 150` | `ceil((150+16+8)/121.3)` = `ceil(1.44)` | **2** | alt sınır = 2 satır (220dp) — **zaten istediğimiz yer** |
| `minHeight = 200` (öneri) | `ceil(224/121.3)` = `ceil(1.85)` | **2** | varsayılan 2 satır (220dp) |
| `minResizeHeight = 100` | `ceil(124/121.3)` = `ceil(1.02)` | **2** | değişmez |
| `minResizeHeight = 97` | `ceil(121/121.3)` = `ceil(1.00)` | **1** | 1 satır ≈ **97dp** → **içerik 135dp, kırpılır** |

**Sonuç:** `minResizeHeight=150dp` "etkisiz" değil — **işini yapıyor** ve alt sınırı 3 satırdan 2 satıra indiriyor. Sorun, **varsayılanın** `minHeight=220dp` yüzünden **3 satıra** yuvarlanması (eşik `≤ 218dp`). Kullanıcının gördüğü "dış boyut küçülmüyor" = *widget 3 satırda duruyor*; 2 satırın altına inmek ise içerik (135dp) 1 satıra (97dp) sığmadığı için **doğru olarak engelleniyor**.

Hassasiyet notu: eşik **çok dar** — `c=113.3` iken `minHeight=220` → 3 satır; `c=114` iken aynı değer → 2 satır (`244/122 = 2.000`). Bu yüzden 218dp gibi "tam sınır" değeri değil, **pay bırakan 200dp** öneriliyor (`span=2` için gereken alt koşul: `c ≥ 104dp`; bildirilen ızgarada ~9dp pay).

### 2.3 One UI hakkında **doğrulanmamış** varsayımlar (kanıt yok — ayrı tutuluyor)

- Samsung One UI Home **kapalı kaynak**; yukarıdaki `getSpan/initSpans` kodu **AOSP Launcher3**'e aittir. One UI'ın aynı formülü birebir kullanması **varsayımdır**, kanıtlanmış değildir.
- "One UI ekran yoğunluğuna göre 4×5 / 5×5 / 5×6 ızgara kullanır ve hücre ölçülerini tema/DP ayarıyla değiştirir" — **varsayım**.
- "One UI `targetCellWidth/Height` ipucunu yok sayar" — topluluk iddiası, **doğrulanmadı**; bizim gözlemimizle de çelişmiyor (varsayılan 3 satır, `targetCellHeight=2` ile uyumsuz → ipucunun uygulanmadığı **ihtimali** güçlenir, kanıtlanmaz).
- Yukarıdaki `p=16dp, s=8dp` değerleri **host tarafından** belirlenir ve uygulamadan okunamaz; çözümün tutarlılığı bu iki değere bağlıdır (**varsayım**).
- `dumpsys appwidget` gerçek spanX/spanY göstermez; uygulama `dumpsys` çağıramaz (`android.permission.DUMP` yok). Bu yüzden satır sayısı **dolaylı** (çerçeve ölçümü + adım farkı) çıkarılır.

---

## 3. `widgetRoot` üzerindeki `gravity="center_vertical"` neden yalnız **içeriği** ortalıyor?

Kanıt: `android/app/src/main/res/layout/widget_medicine_summary.xml:37-41` (kök `match_parent × match_parent` + `gravity="center_vertical"`).

1. **Widget'ın dış kutusunu launcher verir.** `RemoteViews` şişirilirken kök view, host'un gönderdiği **tam** ölçüyle (`MeasureSpec.EXACTLY`) ölçülür — bizim teşhis kodumuz da aynen böyle ölçüyor: `WidgetDiagnostics.kt:142-145` (`views.apply(context, host)` + `makeMeasureSpec(widthPx, EXACTLY)` / `(heightPx, EXACTLY)`). `EXACTLY` altında bir view **kendi boyutunu seçemez**; `wrap_content` bile yok sayılır.
2. **`gravity` bir LayoutParams değil, hizalama kuralıdır.** `FrameLayout`'ta `gravity` çocukları **kendi kutusunun içinde** konumlar; kutu değişmedikçe dış çerçeve 1dp bile değişmez. Bu yüzden Tur 55'te yapılan değişiklik **beklendiği gibi** yalnız boşluğu üst/alt arasında paylaştırdı (§4'teki "boşluk simetrik dağıtıldı" sonucu).
3. `match_parent` yükseklik, host'un verdiği **340dp**'yi doldurur; içerik 135dp olduğu için ~205dp boşluk kalır ve `gravity` onu ikiye böler → üstte ~102dp, altta ~102dp. Dış boyut yine 340dp.
4. `minHeight`/`minResizeHeight` **layout ölçüsü değil, manifest/XML meta verisidir**; layout bunları okuyamaz, launcher okur. Bu yüzden "layout'ta küçültme" mümkün değil.

---

## 4. Dış yüksekliği gerçekten azaltabilecek seçenekler (risk sırasıyla)

| # | Seçenek | Beklenen etki | Risk | Değerlendirme |
|---|---|---|---|---|
| **1** | **`minHeight` 220 → ≈200dp** (`WidgetSizePolicy.DEFAULT_HEIGHT_DP` + XML:47 birlikte) | Varsayılan `getSpan` 3 → **2 satır**; çerçeve ~340 → **~220dp**; alt sınır `min(2,2)=2` → 2 satır korunur, 1 satıra inilmez | Izgara farklıysa etkisiz kalır (200 → yine 3 satır) → **zararsız, kendini çürüten** deney; `targetCellHeight=2` ile artık **tutarlı** hale gelir | **Önerilen** |
| 2 | `minResizeHeight` 150 → ↓ (ör. 100–120dp) | Alt sınır 1 satıra inebilir (~97dp) | **Yüksek**: içerik 135dp → 1 satırda **kırpılma**; dikey tutamak `minVSpan < maxVSpan` koşulu bozulursa tutamak kaybolabilir | **Önerilmez** (içeriği feda eder) |
| 3 | `targetCellHeight` 2 → 1 / `targetCellWidth` değişimi | Launcher ipucu uygularsa 1 satır | 3 kart **tek satırda** politikasını bozar, genişliği de etkiler; One UI ipucunu yok sayıyor **olabilir** | **Yasak** (sabit politika) |
| 4 | `resizeMode` → `horizontal` | Dikey tutamak kalkar | Boyut **küçülmez**, yalnızca kullanıcı 2 satıra indiremez → durumu **kötüleştirir** | **Önerilmez** |
| 5 | `maxResizeHeight` ekleme (ör. 260dp) | Büyümeyi sınırlar, **küçültmez** | TALL bandı ve kullanıcı beklentisiyle çelişebilir | Kapsam dışı |
| 6 | Yalnız içerik/boşluk düzenlemesi (Tur 54–55: A + B) | Boşluğun **yeri** değişir, dış çerçeve **değişmez** | — | Tamamlandı; dış boyut için **yetersiz** |

Ek not (3 sütun / 2 satır etkisi): `minHeight=200dp` **genişliğe dokunmaz** (`minWidth=180`, `minResizeWidth=178`, `targetCellWidth=3` sabit) ve kartların **tek satır / eşit genişlik** kuralını değiştirmez; yalnız dikey hücre sayısını 3 → 2'ye indirir. `ROW_GAP_DP=5`, etiket 10sp / sayı 22sp, renkler ve bantlar aynen kalır. İçerik sığma payı: 2 satır ≈220dp çerçeve − kök padding 12dp = 208dp kullanılabilir; en büyük içerik (TALL 137dp) → **~71dp pay** (bugün 3 satırda ~205dp ölü boşluk var).

---

## 5. Ölçüm durumu ve eksikler

| Alan | Bugün bilinen | Kaynak / not |
|---|---|---|
| Varsayılan çerçeve | **294 × 340dp** | **Eski APK** ölçümü (`.63`/`.64` öncesi); `.66` sonrası **ölçüm yok** |
| Dikey en küçük | **180 × 220dp** | Eski APK; "min" alanı (`OPTION_APPWIDGET_MIN_*`) mu çerçeve mi olduğu **belirsiz** — rapor bu belirsizliği §2.2'de tek tutarlı çözümle kapattı |
| Görünür içerik | **≈125–150dp** | Eski APK; `.66`'da ortalama sonrası **yükseklik değişmedi**, yalnız konum değişti |
| Hücre yüksekliği | **≈113dp (türetilmiş)** | `340/220` ölçümlerinden AOSP denklemiyle; **doğrudan ölçülmedi** |
| Hücre adımı (cell+spacing) | **~121dp (türetilmiş)** | Aynı çözümden; cihazda **+1 adım** ölçümüyle doğrulanmalı |
| `dumpsys appwidget` çıktısı | **yok** | Android 11+ kısıtları + uygulama `DUMP` izni alamaz; kullanıcıdan dosya bekleniyor |

Eksik olan tek şey: **aynı APK'da üç noktalı ölçüm** (varsayılan / dikey en küçük / bir adım büyük). Bu üçü, hücre adımını (±1dp) verir ve §2.2'deki çözümü **kanıta** çevirir.

---

## 6. Tek önerilen yaklaşım + doğrulama testi

### Öneri (tek)

> **`minHeight` 220dp → 200dp.** `WidgetSizePolicy.DEFAULT_HEIGHT_DP` (`:191`) ile `medicine_widget_info.xml:47` **birlikte** değişir; `minResizeHeight=150dp`, `minWidth=180dp`, `minResizeWidth=178dp`, `resizeMode`, `targetCell*` (3×2) ve layout **aynen kalır**.
> Gerekçe: bu ızgarada `minHeight` varsayılan hücre sayısını belirleyen **tek** değişkendir ve `220dp` eşiği (`≤218dp`) 1dp'lik farkla aşıyor; `200dp` aynı ızgarada **2 satıra** yuvarlanır, alt sınır da 2 satır kalır (1 satıra inmez → içerik korunur). Değişecek testler: `test/widget-size-source.test.cjs`, `WidgetSizePolicyTest.kt`, `test/widget-resize.test.cjs` içindeki `220` beklentileri + `docs/`.

### Bunu doğrulayacak cihaz testi (tek protokol)

**A) Mevcut APK `.66` ile temel ölçüm (değişiklik yok):**
1. Widget'ı ana ekrandan **sil**, yeniden ekle (varsayılan yerleşim kaydı).
2. Widget içi teşhis ekranını aç → **rapor oluştur / dışa aktar** (`entries.jsonl`).
3. Aynı widget'ta dikey tutamağı **en küçüğe** sürükle → tekrar rapor oluştur.
4. Dikey tutamağı **bir adım** büyüt → tekrar rapor oluştur.
5. Üç kaydın şu alanlarını paylaş: `minH`, `maxH`, `olculenCerceveH` (çerçeve), `olculenIcerikDp`, `sığıyor`, `tetikleyici`.

**B) Öneri uygulandıktan sonra (ayrı deneme APK'sı, `main`'e değil PR #121'e):** aynı 5 adım.

**Beklenen (hipotez doğruysa):**

| Ölçüm | Bugün (`.66`) | `minHeight=200` sonrası |
|---|---|---|
| Varsayılan çerçeve H | ~340dp (3 satır) | **~220dp (2 satır)** |
| Dikey en küçük çerçeve H | ~220dp (2 satır) | **~220dp (2 satır, değişmez)** |
| Tek adım H farkı | ~121dp | ~121dp (hücre adımı aynı) |
| 1 satıra inme | yok | **yok** (beklenen: inmemeli) |
| `sığıyor` | `SIĞIYOR` | `SIĞIYOR` (içerik 135–149dp ≤ 208dp) |

**Karar kuralları:**
- Varsayılan çerçeve **340 → ~220dp** düşerse → hipotez **doğrulandı**; değişiklik yayına alınır.
- Varsayılan **340dp'de kalırsa** → One UI AOSP formülünü uygulamıyor demektir (**çürütüldü**); bu durumda `minHeight`/`minResizeHeight` ile oynanması **bırakılır** ve konu "launcher davranışı" olarak kapatılır (XML'e dokunulmaz).
- Dikey en küçük **220dp'nin altına** inerse → beklenmedik; içerik kırpılma kontrolü yapılır ve değişiklik geri alınır.

---

## 7. Doğrulanmayan noktalar (dürüstlük bölümü)

1. Cihazda **fiziksel/emülatör ölçümü bu ortamda yapılmadı** (adb, Android SDK, KVM yok); §2.2 tamamen kullanıcı bildirimi + AOSP matematiğine dayanır.
2. `widgetPadding=16dp`, `cellSpacing=8dp`, `cellY≈113dp` → **varsayım**; cihazda +1 adım ölçümüyle doğrulanmalı.
3. One UI Home'un AOSP `getSpan/initSpans` kodunu birebir kullanıp kullanmadığı **bilinmiyor**.
4. "Varsayılan 3 satır" okuması, bildirilen **340dp** ve **220dp** değerlerinin aynı ızgarada, tam sayı satırlarla alındığı varsayımına dayanır.
5. `.66` (ortalama) sonrası **yeni ölçüm yok**; ortalama değişikliğinin dış boyuta etkisinin **sıfır** olduğu, `gravity`'nin tanımı gereği **beklenti**dir, ölçümle teyit edilmedi.
6. Öneri uygulanırsa `DEFAULT_HEIGHT_DP` değişikliği **`TALL_MIN_HEIGHT_DP=250`** bandını ve `requiredHeightDp` kontrollerini etkileyebilir; ilgili `check(...)` ve testlerin güncellenmesi gerekir (bu turda **yapılmadı**).

---

## 8. Uygulama (Tur 57) — onaylanan tek öneri kodda

Kullanıcı onayı (PR #121) ile **yalnızca iki değer** değişti:

| Dosya | Önce | Sonra |
|---|---|---|
| `android/app/src/main/res/xml/medicine_widget_info.xml` (`minHeight`) | `220dp` | **`200dp`** |
| `android/app/src/main/java/com/ozkkkk/ilactakip/widget/WidgetSizePolicy.kt` → aslı `com/ozzkkk/...` (`DEFAULT_HEIGHT_DP`) | `220` | **`200`** |
| Diğer her şey | — | `minWidth 180`, `minResizeWidth 178`, `minResizeHeight 150`, `targetCell` 3 × 2, `resizeMode`, bantlar, `ROW_GAP_DP=5`, renkler, puntolar (10sp/22sp), layout: **değişmedi** |

**Yayın:** sürüm `2026.12.25.67` · APK [apk-2026.12.25.67](https://github.com/ozzkkk/ilachatirlatici/releases/download/apk-2026.12.25.67/app-debug.apk) (4 484 355 B) ·
CI `Build Android APK` `52714739651` ✅ (93 birim testi, 0 başarısız) · `Validate` `52714745556` ✅ · `npm test` 1631 PASS.

**Test tarafı:** `WidgetSizePolicyTest` yeni eşiğe göre güncellendi; `measuredGridDefaultIsTwoRowsInsteadOfThree`
AOSP `getSpan` formülünü (dolgu 16dp + boşluk 8dp, hücre 113dp) doğrudan sınar:
`span(220) = 3`, `span(200) = 2`, `span(150) = 2` ve 1 satırlık çerçevenin (97dp) içeriğe (123dp) yetmediğini doğrular.

**Sıradaki adım:** §6'daki üç noktalı cihaz ölçümünün `.67` ile tekrarlanması. Beklenen: varsayılan çerçeve
~**220dp** (2 satır), dikey en küçük değişmez (~220dp), dikey adım ~121dp, 1 satıra inilmez, `sığıyor = SIĞIYOR`.
Çerçeve 340dp'de kalırsa hipotez çürütülür ve XML'e başka dokunulmaz.

## Kaynaklar

- AOSP Launcher3, `LauncherAppWidgetProviderInfo.initSpans/getSpan/getMinSpans` (main):
  `https://android.googlesource.com/platform/packages/apps/Launcher3/+/refs/heads/main/src/com/android/launcher3/widget/LauncherAppWidgetProviderInfo.java`
- AOSP Launcher3, `AppWidgetResizeFrame` (tutamak görünürlüğü: `minSpan < numRows`, `maxSpan > 1`, `minSpan < maxSpan`).
- Android dokümanı, *AppWidgetProviderInfo* (`minWidth/minHeight`, `minResize*`, `targetCell*`, `resizeMode`) ve *Provide flexible widget layouts*.
- Depo: `res/xml/medicine_widget_info.xml`, `WidgetSizePolicy.kt`, `MedicineWidgetProvider.kt`, `layout/widget_medicine_summary.xml`, `WidgetDiagnostics.kt:142-145`, `docs/widget-diagnostics.md`.
