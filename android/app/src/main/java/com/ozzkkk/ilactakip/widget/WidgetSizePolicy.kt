package com.ozzkkk.ilactakip.widget

/**
 * Widget'ın yerleşim ve yeniden boyutlandırma kararları — **tek doğruluk kaynağı**.
 * Saf Kotlin: Android/JSON bağımlılığı yok, bu yüzden JVM birim testleriyle doğrulanır.
 * `android/app/src/main/res/layout/widget_medicine_summary.xml`,
 * `android/app/src/main/res/xml/medicine_widget_info.xml`, [MedicineWidgetProvider] ve
 * `test/widget-*.test.cjs` buradaki değerleri doğrular; kodda ikinci bir boyut kaynağı yoktur.
 *
 * ## Kesin yerleşim: 3 sütun × 2 satır
 * 1. satır: solda "SIRADAKİ İLAÇ" etiketi ve ilaç adı, sağda büyük saat ([Plan.timeSp]).
 * İkisi yan yana sığmazsa etiket/saat ölçüme dayalı olarak küçülür ([firstRowSpFor]) — kırpılma yok.
 * 2. satır: ALINDI · BEKLİYOR · ALINMADI — her boyutta **tek satırda**, eşit genişlikte.
 *
 * Üçüncü bir satır yoktur: eski "İlaç Takip · Bugün" başlığı kaldırıldı, boş durum mesajı yalnız
 * veri yokken görünür. Bu yüzden içerik yüksekliği yalnızca iki satırdan oluşur ve
 * [requiredHeightDp] gerçekten uygulanan ölçülerden (plan) hesaplanır — elle yazılmış sabit yoktur.
 *
 * ## Kartlar (Issue #125)
 * Kart kutusu `wrap_content`: yükseklik = sayı + etiket + 2 × [CARD_VERTICAL_PADDING_DP]. Widget
 * büyüdüğünde yeşil kutu uzamaz; artan alanı kart **satırı** (`layout_weight = 1`) emer, kartlar
 * satır içinde `gravity="center_vertical"` ile ortalanır (Issue #122'deki ölü yeşil bant geri
 * gelmez). Sayı ve etiket kart içinde hem yatay hem dikey ortalanır.
 *
 * ## Yatay taban ölçüme dayanır
 * Android widget'ları sistem yazı tipiyle çizilir; en uzun etiket "ALINMADI" Roboto Bold'da
 * 4.7021 em yer kaplar (8 glifin hmtx advance toplamı / unitsPerEm 2048, Türkçe "İ" dahil) →
 * 10sp'de 47.02dp. Kart = ceil(47.02) + 2 × 1dp iç boşluk + 2dp pay = 52dp;
 * üç kart tek satırda: 3 × 52 + 2 × 3 + 2 × 8 = **178dp** ([MIN_RESIZE_WIDTH_DP]).
 *
 * ## Boyut kaynakları (Issue #120, #124)
 * - `minWidth`/`minHeight`: varsayılan (başlangıç) boyut. `minHeight` = **200dp** = iki satırlık
 *   yerleşim. Tur 57 (Issue #121): 220dp, ölçülen ızgarada (hücre ≈113dp) `ceil(244/121) = 3`
 *   satıra yuvarlanıp widget'ı 3 satırda doğuruyordu; 200dp aynı ızgarada `ceil(224/121) = 2`
 *   satırdır ve 5 satırlı ızgaralarda (120-150dp hücre) da 2 satır verir.
 * - `targetCellWidth/targetCellHeight` (API 31+): tanımlıysa launcher bunları `minWidth`/
 *   `minHeight` YERİNE kullanır → 3 × 2.
 * - `minResizeWidth/minResizeHeight`: kullanıcının inebileceği alt sınır; değer `min*`'dan BÜYÜKSE
 *   Android yok sayar → 178 < 180 ve 150 < 200 (geçerli).
 * - `onAppWidgetOptionsChanged` **taze** `newOptions` paketini kullanır; `OPTION_APPWIDGET_MIN/MAX_*`
 *   mevcut boyuttur, `OPTION_APPWIDGET_SIZES` yalnızca olası boyutlardır (API 31+ için
 *   `RemoteViews(sizeMap)` varyantları üretilir).
 *
 * ## One UI ve hücre yuvarlaması
 * Launcher alanı hücre cinsinden verir; dp değerleri yukarı yuvarlanır (Issue #123: 210dp genişlik
 * ~65dp hücrelerde 4 sütun kaplıyordu). Bu yüzden widget'ın hücre sayısı `min*`/`minResize*`
 * değerlerinin hücre boyutuna bölümüyle belirlenir; tek bir dp değerini düşürmek hücre sayısını
 * değiştirmez. Ayrıntı: [MIN_RESIZE_HEIGHT_DP].
 */
object WidgetSizePolicy {

    /** Kartlar her zaman tek satırda: Alındı · Bekliyor · Alınmadı. */
    const val CARD_COLUMNS = 3

    /** Kartlar arası boşluk (düzendeki 3dp layout_marginStart ile aynı). */
    const val CARD_GAP_DP = 3

    /** Widget yatay kenar boşluğu (düzendeki 8dp paddingStart/End ile aynı). */
    const val PADDING_DP = 8

    /** Yatay kenar boşluğu: tasarım gereği her boyutta korunur. */
    const val HORIZONTAL_PADDING_DP = PADDING_DP

    /** Kökün dikey kenar boşluğu üst sınırı (TALL bant): alan boşluğa değil içeriğe gider. */
    const val MAX_ROOT_VERTICAL_PADDING_DP = 8

    /** "Sıradaki İlaç" kartının dikey iç boşluğu üst sınırı: alan gereksiz yükselmez. */
    const val MAX_NEXT_CARD_PADDING_DP = 5

    /** Kartın kendi yatay iç boşluğu (düzendeki 1dp paddingStart/End ile aynı). */
    const val CARD_INNER_PADDING_DP = 1

    /**
     * Kartın dikey iç boşluğu (düzendeki 2dp paddingTop/Bottom ile aynı).
     * Issue #125: kart yüksekliği İÇERİĞE bağlı — `wrap_content` ve bu tek boşluk. Böylece
     * sayı + etiket + 2 × 2dp dışında dikey pay kalmaz; kart widget büyüdükçe uzamaz.
     */
    const val CARD_VERTICAL_PADDING_DP = 2

    /** 1. satır (sıradaki doz) ile 2. satır (kartlar) arasındaki boşluk (düzendeki 5dp). */
    const val ROW_GAP_DP = 5

    /** İlaç adının kart etiketinden kaç sp büyük olduğu (12sp ↔ 10sp, 13sp ↔ 11sp). */
    const val NAME_SP_ABOVE_LABEL = 2f

    /**
     * 1. satırdaki "SIRADAKİ İLAÇ" etiketinin genişliği — **ölçüm** (Roboto Bold hmtx toplamı /
     * upem 2048): 6.8755 em → 10sp'de 68.75dp, 11sp'de 75.63dp.
     */
    const val NEXT_LABEL_TEXT_EM = 6.8755f

    /**
     * Saatin genişliği — **ölçüm**: "23:45" Roboto Bold'da 2.5771 em (rakamlar tabular, tüm
     * "00:00"–"23:59" değerleri aynı genişlikte) → 26sp'de 67.0dp, 30sp'de 77.3dp.
     */
    const val CLOCK_TEXT_EM = 2.5771f

    /** Etiket ile saat arasındaki en az boşluk (düzendeki 6dp layout_marginStart). */
    const val CLOCK_GAP_DP = 6

    /** Saatin küçülebileceği en alt boyut: altında saat okunaksız olur. */
    const val MIN_CLOCK_SP = 18f

    /**
     * Tek satır metnin yüksekliği / punto oranı. Roboto varsayılan satır aralığında
     * (ascent + descent + leading) ≈ 1.17 em; yuvarlama payıyla 1.2 kullanılır.
     * [contentHeightDp] gerçek içerik yüksekliğini bu oranla hesaplar.
     */
    const val LINE_HEIGHT_FACTOR = 1.2f

    /**
     * Android'in erişilebilirlik ayarlarında izin verdiği en büyük yazı ölçeği.
     * [requiredHeightDp] içeriğin **en kötü durumda** (en büyük yazıyla) sığdığı yüksekliği
     * hesaplar; minResizeHeight bundan küçük olamaz.
     */
    const val MAX_FONT_SCALE = 1.3f

    /**
     * Etiket metin genişliği: **tahmin değil, ölçüm**. En uzun etiket "ALINMADI" Roboto Bold'da
     * 4.7021 em yer kaplar → 10sp'de 47.02dp, 11sp'de 51.72dp.
     *
     * "BEKLİYOR" 4.6152 em (46.15dp @10sp) ve "ALINDI" 3.1533 em (31.53dp @10sp) daha dardır;
     * kart genişliğinin tek kısıtı "ALINMADI"dır. Sayılar da kısıt değildir (22sp'de iki hane
     * 25.24dp). Bu yüzden yatay taban YALNIZCA bu ölçümden türetilir.
     */
    const val LONGEST_LABEL_EM = 4.7021f

    /** Etiketlerin tasarım (ve taban) yazı boyutu — #119 değeri; tabanın altına inilmez. */
    const val MIN_LABEL_SP = 10f

    /** Uzun (TALL) bantta etiketin büyüdüğü boyut: yalnızca kart yeterince genişse uygulanır. */
    const val TALL_LABEL_SP = 11f

    /** Aşırı sistem yazı ölçeğinde bile etiketin küçülebileceği en alt sınır (sp). */
    const val MIN_LAYOUT_LABEL_SP = 8f

    /** Ölçüm ve piksel yuvarlama payı: en dar genişlikte metin taşmasın diye ayrılan dp. */
    const val CARD_TEXT_SAFETY_DP = 2

    /** Verilen yazı boyutunda en uzun etiketin genişliği (dp, fontScale = 1). */
    fun labelWidthDp(labelSp: Float): Float = LONGEST_LABEL_EM * labelSp

    /**
     * Bir kartın okunabilirlik tabanı — **tek doğruluk kaynağı**:
     * ceil(en uzun etiket @10sp) + 2 × 1dp iç boşluk + 2dp pay = **52dp**.
     * [MIN_RESIZE_WIDTH_DP] ve `medicine_widget_info.xml` değerleri buradan türetilir.
     */
    val MIN_CARD_WIDTH_DP: Int =
        kotlin.math.ceil(labelWidthDp(MIN_LABEL_SP).toDouble()).toInt() +
            2 * CARD_INNER_PADDING_DP + CARD_TEXT_SAFETY_DP

    /**
     * Yatay alt sınır (üç kart tek satırda, kesilmeden):
     * 3 × [MIN_CARD_WIDTH_DP] + 2 × [CARD_GAP_DP] + 2 × [PADDING_DP] = **178dp**.
     * `medicine_widget_info.xml` içindeki `minResizeWidth` ile aynı olmalı (test doğrular).
     * Android dokümanı: `minResizeWidth`, `minWidth`'dan büyükse yok sayılır — bu yüzden
     * [DEFAULT_WIDTH_DP] ≥ bu değer olmak zorundadır.
     */
    val MIN_RESIZE_WIDTH_DP: Int = CARD_COLUMNS * MIN_CARD_WIDTH_DP +
        (CARD_COLUMNS - 1) * CARD_GAP_DP + 2 * PADDING_DP

    /** Bu yüksekliğin altında yazılar küçülür; kartlar tek satırda ve tam etiketle kalır. */
    const val SHORT_MAX_HEIGHT_DP = 165

    /** Bu yükseklikten sonra içerik büyütülür: boş yeşil alan yerine okunaklı içerik. */
    const val TALL_MIN_HEIGHT_DP = 250

    /** Hedef başlangıç boyutu (hücre): 3 sütun × 2 satır — Android 12+ `targetCell*` değerleri. */
    const val TARGET_COLUMNS = 3
    const val TARGET_ROWS = 2

    /**
     * Varsayılan (başlangıç) genişlik = **180dp**.
     *
     * Android rehberi (Provide flexible widget layouts): 3 sütunluk bir widget'ın tipik 5×4
     * ızgarada kapladığı alan 203dp'dir (3 × 73 − 16) ve rehberin örnek XML'i 3 × 2 varsayılan
     * boyut için `minWidth="180dp"` kullanır. 203dp'ye çıkmak Issue #123'ü geri getiriyordu
     * (210dp ~65dp hücrelerde 4 sütuna yuvarlanıyordu), bu yüzden 180dp korunur.
     *
     * Sınır: 178dp ≤ 180dp olmalıdır — Android `minResizeWidth`'ı `minWidth`'dan büyükse yok sayar.
     */
    val DEFAULT_WIDTH_DP: Int = 180

    /**
     * Varsayılan (başlangıç) yükseklik = **200dp** = gerçek **iki satırlık** yerleşim.
     *
     * Tur 57 (Issue #121): cihaz ölçümleri (çerçeve 294 × 340dp, dikey en küçük 220dp) AOSP
     * `getSpan(size) = ceil((size + hostPadding + cellSpacing) / (cell + cellSpacing))` ile
     * çözüldüğünde hücre ≈113dp, boşluk 8dp, host dolgusu 16dp çıkıyor:
     *   - 220dp → `ceil(244 / 121) = **3 satır**` (widget 3 satırda doğuyordu, ~340dp çerçeve)
     *   - 200dp → `ceil(224 / 121) = **2 satır**` (~220dp çerçeve)
     * Eşik `≤ 218dp` olduğu için 220dp 2dp farkla 3 satıra düşüyordu; 200dp pay bırakır.
     * 5 satırlı ızgaralarda (120-150dp hücre) 200dp hâlâ 2 satırdır. 4 satırlı ızgaralarda
     * (≈190-215dp hücre) 200dp tek satıra yuvarlanır; orada tek satırın kendisi (~200dp) en büyük
     * içerikten ([requiredHeightDp]`(TALL)` = 137dp) büyük olduğu için kırpma olmaz.
     * `minResizeHeight` (150dp) değişmedi: alt sınır `min(2, 2) = 2` satır kalır, tek satıra
     * inilmez (1 satır ≈97dp < içerik).
     */
    const val DEFAULT_HEIGHT_DP = 200

    /**
     * Dikey alt sınır = **150dp**.
     *
     * İki bileşen var:
     * 1. İçerik: [requiredHeightDp]`(SHORT)` = iki satırlık yerleşimin **en büyük yazı ölçeğinde**
     *    (×1.3) gerektirdiği yükseklik = 123dp. Alt sınır bunun altına inemez (pay: 27dp).
     * 2. Launcher hücresi: One UI alanı hücre cinsinden verir ve dp'yi yukarı yuvarlar. Tek hücre
     *    ~120-150dp olduğu için 150dp, tek hücreye **sığmayan** ilk değerdir; yani launcher en az
     *    iki satır vermek zorunda kalır (bu yüzden iki satırlık minimum daha aşağı inemez). Değer
     *    tek hücrenin altına (ör. 140dp) indirilseydi One UI tek satıra izin verirdi: 1 satırlık
     *    alan (~143dp) 123dp'lik içeriği yalnızca ~20dp (%14) payla taşır, launcher'ın kendi kenar
     *    boşlukları/piksel yuvarlaması bu payı tüketip kırpma yapabilir. Bu yüzden 150dp korunur.
     *
     * `medicine_widget_info.xml` içindeki `minResizeHeight` bununla aynı olmalı (test doğrular).
     */
    const val MIN_RESIZE_HEIGHT_DP = 150

    init {
        // Tek doğruluk kaynağı: XML'deki minWidth bu değerlerle tutarlı olmak zorunda.
        check(DEFAULT_WIDTH_DP >= MIN_RESIZE_WIDTH_DP) {
            "DEFAULT_WIDTH_DP ($DEFAULT_WIDTH_DP) < MIN_RESIZE_WIDTH_DP ($MIN_RESIZE_WIDTH_DP): " +
                "Android minResizeWidth'ı yok sayardı."
        }
        check(MIN_CARD_WIDTH_DP >= labelWidthDp(MIN_LABEL_SP) + 2 * CARD_INNER_PADDING_DP) {
            "MIN_CARD_WIDTH_DP en uzun etiketi (${LONGEST_LABEL_EM}em) kesiyor."
        }
        check(DEFAULT_HEIGHT_DP >= MIN_RESIZE_HEIGHT_DP) {
            "DEFAULT_HEIGHT_DP ($DEFAULT_HEIGHT_DP) < MIN_RESIZE_HEIGHT_DP " +
                "($MIN_RESIZE_HEIGHT_DP): Android minResizeHeight'ı yok sayardı."
        }
        check(MIN_RESIZE_HEIGHT_DP >= requiredHeightDp(HeightBand.SHORT)) {
            "MIN_RESIZE_HEIGHT_DP ($MIN_RESIZE_HEIGHT_DP) iki satırlık içeriğe " +
                "(${requiredHeightDp(HeightBand.SHORT)}dp) yetmiyor."
        }
        check(requiredHeightDp(HeightBand.NORMAL) <= SHORT_MAX_HEIGHT_DP) {
            "NORMAL bant içeriği (${requiredHeightDp(HeightBand.NORMAL)}dp) bandın " +
                "başladığı yüksekliğe ($SHORT_MAX_HEIGHT_DP dp) sığmıyor."
        }
        check(requiredHeightDp(HeightBand.TALL) <= TALL_MIN_HEIGHT_DP) {
            "TALL bant içeriği (${requiredHeightDp(HeightBand.TALL)}dp) bandın " +
                "başladığı yüksekliğe ($TALL_MIN_HEIGHT_DP dp) sığmıyor."
        }
    }

    /** Yükseklik bandı: içerik yoğunluğunu belirler. */
    enum class HeightBand { SHORT, NORMAL, TALL }

    /**
     * Belirli bir boyut için uygulanacak somut görünüm değerleri.
     * Başka satır yoktur: 1. satır (etiket + ad + saat) ve 2. satır (üç kart) yeterlidir.
     */
    data class Plan(
        val band: HeightBand,
        /** Tek kartın hesaplanan genişliği (dp) — etiket boyutu buna göre sınırlanır. */
        val cardWidthDp: Float,
        val horizontalPaddingDp: Int,
        val rootVerticalPaddingDp: Int,
        val nextCardPaddingDp: Int,
        /** Kart etiketi (ALINDI / BEKLİYOR / ALINMADI) — kart genişliğine sığan boyut. */
        val labelSp: Float,
        /** "SIRADAKİ İLAÇ" etiketi: sığmazsa 8sp'ye kadar küçülür, aşırı ölçekte 0f = gizli. */
        val nextLabelSp: Float,
        /** İlaç adı: ilk satırda etiketin altında, tam genişlikte (kırpılmasın diye). */
        val nameSp: Float,
        val numberSp: Float,
        /** Saat: ilk satırın SAĞINDA, büyük ve okunaklı; gerekirse 18sp'ye kadar küçülür. */
        val timeSp: Float
    )

    /**
     * Widget genişliği: `OPTION_APPWIDGET_MIN_WIDTH` geçerli genişliğin alt sınırıdır, bu yüzden
     * taşma olmaması için o kullanılır; yoksa üst sınır, o da yoksa varsayılan.
     */
    fun widthFrom(minWidthDp: Int, maxWidthDp: Int): Int = when {
        minWidthDp > 0 -> minWidthDp
        maxWidthDp > 0 -> maxWidthDp
        else -> DEFAULT_WIDTH_DP
    }

    /**
     * Launcher'ın verdiği `AppWidgetManager` seçeneklerinden **mevcut** boyutu çıkarır.
     *
     * Android dokümanı (AppWidgetManager):
     * - `OPTION_APPWIDGET_MIN_WIDTH/HEIGHT`: widget **örneğinin şu anki** genişlik/yüksekliğinin
     *   alt sınırı (dip). Kullanıcı tutamacı sürükledikçe güncellenir → **birincil kaynak budur**.
     * - `OPTION_APPWIDGET_SIZES`: widget'ın alabileceği **olası** boyutlar listesi. Mevcut boyut
     *   değildir; çoğu launcher yalnızca varsayılan/başlangıç boyutunu koyar.
     *
     * Issue #124 (dikey boyutlandırmada içerik donuyordu): önceki sürüm bu listeyi birincil kabul
     * edip "mevcut alt sınırdan büyük en küçük adayı" seçiyordu. Liste sabit olduğu için dönen
     * boyut da sabit kalıyor; yükseklik bandı hiç değişmiyordu. Artık liste yalnızca MIN/MAX bilgisi
     * yoksa kullanılır ve asla mevcut boyutun önüne geçmez.
     *
     * Sonuç, politika tabanlarının ([MIN_RESIZE_WIDTH_DP], [MIN_RESIZE_HEIGHT_DP]) altına inemez;
     * böylece launcher abartılı küçük bir değer bildirse bile içerik kırpılmaz.
     */
    fun sizeFromOptions(
        minWidthDp: Int,
        minHeightDp: Int,
        maxWidthDp: Int,
        maxHeightDp: Int,
        candidates: List<Pair<Int, Int>> = emptyList()
    ): Pair<Int, Int> {
        val valid = candidates.filter { it.first > 0 && it.second > 0 }
        val smallestCandidate = valid.minByOrNull { it.first.toLong() * it.second }
        val width = when {
            minWidthDp > 0 -> minWidthDp
            maxWidthDp > 0 -> maxWidthDp
            else -> smallestCandidate?.first ?: DEFAULT_WIDTH_DP
        }
        val height = when {
            minHeightDp > 0 -> minHeightDp
            maxHeightDp > 0 -> maxHeightDp
            else -> smallestCandidate?.second ?: DEFAULT_HEIGHT_DP
        }
        return maxOf(width, MIN_RESIZE_WIDTH_DP) to maxOf(height, MIN_RESIZE_HEIGHT_DP)
    }

    /**
     * `RemoteViews(sizeMap)` için üretilecek en fazla boyut varyantı: her varyant tam bir
     * RemoteViews + içerik demektir, gereksiz parcel/bellek maliyeti yaratmayalım.
     */
    const val MAX_VARIANTS = 6

    /**
     * Boyuta göre üretilecek RemoteViews varyantlarının **sıralı listesi** (Issue #124'ün devamı).
     *
     * Kurallar (JVM testleriyle doğrulanır):
     * 1. **Mevcut boyut her zaman ilk elemandır** — launcher en yakın varyantı seçse bile tam
     *    boyutlu varyant mevcut olmalı, yoksa içerik bir bant kayabilir.
     * 2. Tekrarlar atılır (aynı boyut iki kez üretilmez).
     * 3. Geçersiz (≤ 0) boyutlar atılır ve her boyut politika tabanına kenetlenir
     *    ([MIN_RESIZE_WIDTH_DP], [MIN_RESIZE_HEIGHT_DP]) — hiçbir varyant içeriği kırpmaz.
     * 4. Liste [MAX_VARIANTS] ile sınırlanır.
     *
     * Böylece gerçek yükseklik değişiminde hem `current` hem de olası boyutlar için ayrı plan
     * uygulanır (yazı boyutları, boşluklar ve bant), yani boyut değişikliği ekrana gerçekten yazılır.
     */
    fun variantSizes(
        current: Pair<Int, Int>,
        candidates: List<Pair<Int, Int>>,
        max: Int = MAX_VARIANTS
    ): List<Pair<Int, Int>> {
        val limit = if (max > 0) max else MAX_VARIANTS
        return (listOf(current) + candidates)
            .filter { it.first > 0 && it.second > 0 }
            // Launcher abartılı küçük bir aday bildirse bile içerik kırpılmasın: her varyant
            // politika tabanına kenetlenir (kartlar üç sütun + iki satır sığacak genişlik/yükseklik).
            .map { maxOf(it.first, MIN_RESIZE_WIDTH_DP) to maxOf(it.second, MIN_RESIZE_HEIGHT_DP) }
            .distinct()
            .take(limit)
    }

    /** Widget yüksekliği: taşma olmaması için alt sınır (`MIN_HEIGHT`) esas alınır. */
    fun heightFrom(minHeightDp: Int, maxHeightDp: Int): Int = when {
        minHeightDp > 0 -> minHeightDp
        maxHeightDp > 0 -> maxHeightDp
        else -> DEFAULT_HEIGHT_DP
    }

    /** Tek kartın genişliği (dp). Kartlar her zaman tek satırda ve eşit genişliktedir. */
    fun cardWidthDp(widthDp: Int): Float {
        val width = if (widthDp > 0) widthDp else DEFAULT_WIDTH_DP
        val gaps = CARD_GAP_DP * (CARD_COLUMNS - 1)
        return (width - 2f * PADDING_DP - gaps) / CARD_COLUMNS
    }

    /**
     * Bir boyutun launcher ızgarasında kaç hücreye yuvarlandığı. One UI (ve platform) boyutu
     * bir üst hücreye yuvarlar; bu yardımcı "3 × 2" iddiasını JVM testleriyle doğrulamayı sağlar.
     */
    fun cellsFor(sizeDp: Int, cellSizeDp: Int): Int =
        if (cellSizeDp <= 0 || sizeDp <= 0) 0
        else kotlin.math.ceil(sizeDp.toDouble() / cellSizeDp).toInt()

    fun bandFor(heightDp: Int): HeightBand {
        val height = if (heightDp > 0) heightDp else DEFAULT_HEIGHT_DP
        return when {
            height < SHORT_MAX_HEIGHT_DP -> HeightBand.SHORT
            height >= TALL_MIN_HEIGHT_DP -> HeightBand.TALL
            else -> HeightBand.NORMAL
        }
    }

    /**
     * Kart etiketinin, kart genişliğine ve kullanıcının sistem yazı ölçeğine (fontScale) sığan en
     * büyük yazı boyutu. **Metin hiçbir genişlikte kırpılmaz**: sığmıyorsa yazı küçülür, taşmaz.
     *
     * En dar genişlikte (178dp → kart 52dp) 10sp sığar (47.02 + 2 ≤ 52); 11sp sığmadığı için uzun
     * (TALL) banttaki etiket ancak kart ≥ 53.7dp (widget ≥ 183dp) iken büyür. Sistem yazı ölçeği
     * büyütüldüğünde de yazı taşmak yerine bir kademe küçülür.
     */
    fun labelSpFor(cardWidthDp: Float, desiredSp: Float, fontScale: Float = 1f): Float {
        val available = cardWidthDp - 2f * CARD_INNER_PADDING_DP
        val scale = if (fontScale > 0f) fontScale else 1f
        var sp = kotlin.math.floor(desiredSp.toDouble()).toFloat()
        while (sp > MIN_LAYOUT_LABEL_SP && labelWidthDp(sp) * scale > available) sp -= 1f
        return sp
    }

    /**
     * 1. satırın yazı boyutları: soldaki "SIRADAKİ İLAÇ" etiketi ve sağdaki saat **yan yana
     * kırpılmadan** sığmalı. Genişlik yetmiyorsa önce etiket, sonra saat küçülür (tabanlar:
     * [MIN_LAYOUT_LABEL_SP] ve [MIN_CLOCK_SP]); böylece hiçbir genişlikte metin taşmaz/kesilmez.
     *
     * Hesap ölçüme dayanır: kullanılabilir genişlik = widget genişliği − 2 × [PADDING_DP] (kök) −
     * 2 × [HORIZONTAL_PADDING_DP] ("Sıradaki İlaç" kartı); gereken genişlik =
     * [NEXT_LABEL_TEXT_EM] × etiket + [CLOCK_GAP_DP] + [CLOCK_TEXT_EM] × saat.
     *
     * Dönen çiftin ilk elemanı `0f` ise etiket gizlenir (yalnız çok büyük yazı ölçeklerinde;
     * sağlayıcı `View.GONE` uygular) — metin asla kırpılmaz.
     */
    fun firstRowSpFor(
        widthDp: Int,
        desiredLabelSp: Float,
        desiredTimeSp: Float,
        fontScale: Float = 1f
    ): Pair<Float, Float> {
        val width = if (widthDp > 0) widthDp else DEFAULT_WIDTH_DP
        val scale = if (fontScale > 0f) fontScale else 1f
        val available = width - 2f * PADDING_DP - 2f * HORIZONTAL_PADDING_DP
        fun fits(labelSp: Float, timeSp: Float) = NEXT_LABEL_TEXT_EM * labelSp * scale +
            CLOCK_GAP_DP + CLOCK_TEXT_EM * timeSp * scale <= available
        var label = kotlin.math.floor(desiredLabelSp.toDouble()).toFloat()
        var time = desiredTimeSp
        while (label > MIN_LAYOUT_LABEL_SP && !fits(label, time)) label -= 1f
        while (time > MIN_CLOCK_SP && !fits(label, time)) time -= 1f
        // Aşırı yazı ölçeğinde (ör. ×2.0) tabanlarla bile sığmıyorsa etiket gizlenir: satırda
        // yalnızca saat kalır, ilaç adı zaten hemen altında. `0f` = gizli.
        if (!fits(label, time)) return 0f to time
        return label to time
    }

    /**
     * Bandın somut planı. Düzen: 1. satır (etiket + ad + saat), 2. satır (üç kart).
     * Yazı boyutları bandın yükseklik aralığına göre seçilir; ad ve etiketler kart genişliğine
     * ve fontScale'e göre sınırlanır.
     */
    private fun spec(band: HeightBand, widthDp: Int, fontScale: Float): Plan {
        val width = if (widthDp > 0) widthDp else DEFAULT_WIDTH_DP
        val cardWidth = cardWidthDp(width)
        val scale = if (fontScale > 0f) fontScale else 1f
        return when (band) {
            HeightBand.SHORT -> {
                val label = labelSpFor(cardWidth, MIN_LABEL_SP, scale)
                val (nextLabel, clock) = firstRowSpFor(width, MIN_LABEL_SP, 24f, scale)
                Plan(
                    band = band,
                    cardWidthDp = cardWidth,
                    horizontalPaddingDp = HORIZONTAL_PADDING_DP,
                    rootVerticalPaddingDp = 5,
                    nextCardPaddingDp = 4,
                    labelSp = label,
                    nextLabelSp = nextLabel,
                    nameSp = label + NAME_SP_ABOVE_LABEL,
                    numberSp = 22f,
                    timeSp = clock
                )
            }
            HeightBand.NORMAL -> {
                val label = labelSpFor(cardWidth, MIN_LABEL_SP, scale)
                val (nextLabel, clock) = firstRowSpFor(width, MIN_LABEL_SP, 26f, scale)
                Plan(
                    band = band,
                    cardWidthDp = cardWidth,
                    horizontalPaddingDp = HORIZONTAL_PADDING_DP,
                    rootVerticalPaddingDp = 6,
                    nextCardPaddingDp = 4,
                    labelSp = label,
                    nextLabelSp = nextLabel,
                    nameSp = label + NAME_SP_ABOVE_LABEL,
                    numberSp = 22f,
                    timeSp = clock
                )
            }
            HeightBand.TALL -> {
                // 11sp yalnızca kart genişliği yetiyorsa: dar genişlikte 10sp'ye iner, kırpılmaz.
                val label = labelSpFor(cardWidth, TALL_LABEL_SP, scale)
                val (nextLabel, clock) = firstRowSpFor(width, TALL_LABEL_SP, 30f, scale)
                Plan(
                    band = band,
                    cardWidthDp = cardWidth,
                    horizontalPaddingDp = HORIZONTAL_PADDING_DP,
                    rootVerticalPaddingDp = MAX_ROOT_VERTICAL_PADDING_DP,
                    nextCardPaddingDp = MAX_NEXT_CARD_PADDING_DP,
                    labelSp = label,
                    nextLabelSp = nextLabel,
                    nameSp = label + NAME_SP_ABOVE_LABEL,
                    numberSp = 26f,
                    timeSp = clock
                )
            }
        }
    }

    /**
     * Boyuta göre uygulanacak plan. Boyut bilinmiyorsa (0) güvenli varsayılan kullanılır.
     * [fontScale]: sistem yazı ölçeği; etiketler kırpılmasın diye boyut buna göre sınırlanır.
     */
    fun plan(widthDp: Int, heightDp: Int, fontScale: Float = 1f): Plan {
        val width = if (widthDp > 0) widthDp else DEFAULT_WIDTH_DP
        val height = if (heightDp > 0) heightDp else DEFAULT_HEIGHT_DP
        return spec(bandFor(height), width, fontScale)
    }

    /**
     * İki satırlık yerleşimin (1. satır: etiket + ad + saat, 2. satır: üç kart) gerçek içerik
     * yüksekliği. Değerler **uygulanan plandan** ([spec]) gelir — düzende kullanılan dikey
     * boşluklar (kök, "Sıradaki İlaç" kartı, kartlar, [ROW_GAP_DP]) ve satır yükseklikleri
     * ([LINE_HEIGHT_FACTOR]) toplanır. Elle yazılmış bir yükseklik sabiti yoktur.
     */
    fun contentHeightDp(band: HeightBand, fontScale: Float = 1f): Float {
        val scale = if (fontScale > 0f) fontScale else 1f
        val plan = spec(band, DEFAULT_WIDTH_DP, scale)
        fun line(sp: Float) = sp * LINE_HEIGHT_FACTOR * scale
        val firstRow = 2f * plan.nextCardPaddingDp +
            maxOf(line(plan.nextLabelSp), line(plan.timeSp)) + line(plan.nameSp)
        val cardRow = 2f * CARD_VERTICAL_PADDING_DP + line(plan.numberSp) + line(plan.labelSp)
        return 2f * plan.rootVerticalPaddingDp + firstRow + ROW_GAP_DP + cardRow
    }

    /**
     * İçeriğin kesilmeden sığması için gereken en küçük yükseklik (dp) — **en büyük sistem yazı
     * ölçeğinde** ([MAX_FONT_SCALE]) hesaplanır. `minResizeHeight` bunun altına inemez ve bant
     * eşikleri ([SHORT_MAX_HEIGHT_DP], [TALL_MIN_HEIGHT_DP]) bu değerlerin üzerinde olmalıdır;
     * `init` ve JVM testleri bunu doğrular.
     */
    fun requiredHeightDp(band: HeightBand): Int =
        kotlin.math.ceil(contentHeightDp(band, MAX_FONT_SCALE).toDouble()).toInt()
}
