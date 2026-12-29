package com.ozzkkk.ilactakip.widget

/**
 * Widget'ın yeniden boyutlandırma kararları (saf Kotlin: Android/JSON bağımlılığı yok, bu yüzden
 * JVM birim testleriyle doğrulanır).
 *
 * Sorun (Issue #120): Samsung One UI ana ekranında widget'ın köşe tutamaçları görünüyor ama widget
 * ne büyütülebiliyor ne küçültülebiliyordu; ayrıca "Sıradaki İlaç" alanı gereğinden yüksekti.
 * İki ayrı kök neden var:
 *
 * 1. `medicine_widget_info.xml` içinde `minResizeWidth`/`minResizeHeight` tanımlı değildi. Android
 *    bu alanlar yoksa `minWidth`/`minHeight` değerlerini mutlak alt sınır kabul eder; yani widget
 *    başlangıç boyutunun altına inemez. One UI de yerleşimi `minWidth`/`minHeight` ile kendi
 *    ızgarasına göre hesaplayıp `targetCellWidth`/`targetCellHeight` değerlerini çoğu zaman
 *    yok saydığı için tutamaçlar etkisiz kalıyordu.
 * 2. `onAppWidgetOptionsChanged()` yalnızca widget'ı yeniden çiziyor, boyuta göre hiçbir şeyi
 *    değiştirmiyordu; içerik sabit boyutluydu ve daralan alana sığmıyordu.
 *
 * Boşluk dengesi (Issue #122): widget'ın üstünde/altında ölü yeşil alan kalıyordu; nedeni kök
 * düzenin `gravity="center_vertical"` ile içeriği dikeyde ortalamasıydı — launcher içerikten
 * yüksek bir alan verdiğinde artan yükseklik iki yana eşit "boşluk" olarak dağıtılıyordu. Kök
 * artık ortalamaz; artan dikey alanı kart **satırı** (`layout_weight = 1`) emer.
 *
 * Kart yüksekliği (Issue #125): kartlar `match_parent` olduğunda satırın tüm yüksekliğini
 * dolduruyor, widget büyüdükçe yeşil kutular dikeyde şişiyordu (en küçük boyutta bile gereksiz
 * uzundu). Kartlar artık `wrap_content`: yükseklik = sayı + etiket + 2 × [CARD_VERTICAL_PADDING_DP].
 * Satır ağırlıklı kaldığı için artan alan boşluk olarak alta yığılmaz; kartlar bu alanda
 * `gravity="center_vertical"` ile ortalanır (kutu büyümez). Bu yüzden dikey bantlarda yazı
 * boyutları büyürken kart kutuları içerikle sınırlı kalır.
 *
 * Tasarım kararı: **Alındı / Bekliyor / Alınmadı kartları her boyutta TEK SATIRDA kalır.** Bu yüzden
 * yatay alt sınır, üç kartın etiketleri ve sayıları kesilmeden sığdığı gerçek genişlikten
 * hesaplanır ([MIN_RESIZE_WIDTH_DP]) ve widget bu genişliğin altına indirilemez — sütun sayısı
 * boyuta göre değişmez, alternatif (iki sütunlu) yerleşim yoktur.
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

    /** Kökün dikey kenar boşluğu üst sınırı: fazlası boşluk değil, kartlara gider. */
    const val MAX_ROOT_VERTICAL_PADDING_DP = 8

    /** "Sıradaki İlaç" kartının dikey iç boşluğu üst sınırı: alan gereksiz yükselmez. */
    const val MAX_NEXT_CARD_PADDING_DP = 5

    /** Kartın kendi yatay iç boşluğu (düzendeki 1dp paddingStart/End ile aynı). */
    const val CARD_INNER_PADDING_DP = 1

    /**
     * Kartın dikey iç boşluğu (düzendeki 2dp paddingTop/Bottom ile aynı).
     * Issue #125: kart yüksekliği artık İÇERİĞE bağlı — `wrap_content` ve bu tek boşluk.
     * Böylece sayı + etiket + 2 × 2dp dışında dikey pay kalmaz; kart widget büyüdükçe uzamaz.
     */
    const val CARD_VERTICAL_PADDING_DP = 2

    /**
     * Etiket metin genişliği: **tahmin değil, ölçüm**. Android widget'ları sistem yazı tipiyle
     * çizilir; en uzun etiket "ALINMADI" Roboto Bold'da 4.7021 em yer kaplar (8 glifin hmtx
     * advance toplamı / unitsPerEm 2048; Türkçe "İ" glifi dahil, fontTools ile ölçüldü). Buna göre
     * 10sp → 47.02dp, 11sp → 51.72dp.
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
     * ceil(en uzun etiket @10sp) + 2 × 1dp iç boşluk + 2dp pay = ceil(47.02) + 2 + 2 = **52dp**.
     * [MIN_RESIZE_WIDTH_DP] ve `medicine_widget_info.xml` değerleri buradan türetilir; kodda
     * elle yazılmış ikinci bir genişlik yoktur (testler XML ile bu değeri karşılaştırır).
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

    /** Bu yüksekliğin altında yazılar küçülür, ilaç adı gizlenir (kartlar tek satırda kalır). */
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
     * boyut için `minWidth="180dp"` kullanır. Yani 180dp resmi olarak "3 hücre" değeridir.
     * `targetCellWidth/targetCellHeight` tanımlıysa Android 12+ launcher'lar bunları
     * `minWidth`/`minHeight` yerine kullanır (resmi doküman); `minWidth` ise Android 11 ve altı
     * (veya `targetCell*` desteklemeyen launcher'lar) için geçerlidir. Bu yüzden iki değer de
     * 3 × 2 hücreye karşılık gelir.
     *
     * Sınır: 178dp ≤ 180dp olmalıdır — Android `minResizeWidth`'ı `minWidth`'dan büyükse yok sayar.
     */
    val DEFAULT_WIDTH_DP: Int = 180

    /** Varsayılan yükseklik: 2 satır (rehber tablosu: 2 × 118 − 16 = 220dp alan ≥ 180dp). */
    const val DEFAULT_HEIGHT_DP = 180

    init {
        // Tek doğruluk kaynağı: XML'deki minWidth bu değerlerle tutarlı olmak zorunda.
        check(DEFAULT_WIDTH_DP >= MIN_RESIZE_WIDTH_DP) {
            "DEFAULT_WIDTH_DP ($DEFAULT_WIDTH_DP) < MIN_RESIZE_WIDTH_DP ($MIN_RESIZE_WIDTH_DP): " +
                "Android minResizeWidth'ı yok sayardı."
        }
        check(MIN_CARD_WIDTH_DP >= labelWidthDp(MIN_LABEL_SP) + 2 * CARD_INNER_PADDING_DP) {
            "MIN_CARD_WIDTH_DP en uzun etiketi (${LONGEST_LABEL_EM}em) kesiyor."
        }
    }

    /**
     * Dikey alt sınır: içeriğin kesilmeden sığdığı en küçük yükseklik.
     * `medicine_widget_info.xml` içindeki `minResizeHeight` bununla aynı olmalı (test doğrular).
     */
    const val MIN_RESIZE_HEIGHT_DP = 150

    /** Yükseklik bandı: içerik yoğunluğunu belirler. */
    enum class HeightBand { SHORT, NORMAL, TALL }

    /** Belirli bir boyut için uygulanacak somut görünüm değerleri. */
    data class Plan(
        val band: HeightBand,
        /** Tek kartın hesaplanan genişliği (dp) — etiket boyutu buna göre sınırlanır. */
        val cardWidthDp: Float,
        val horizontalPaddingDp: Int,
        val rootVerticalPaddingDp: Int,
        val nextCardPaddingDp: Int,
        val titleSp: Float,
        /** Kart etiketi (ALINDI / BEKLİYOR / ALINMADI) — kart genişliğine sığan boyut. */
        val labelSp: Float,
        /** "SIRADAKİ İLAÇ" etiketi: kart değil, tam genişlikteki satırda durur. */
        val nextLabelSp: Float,
        val numberSp: Float,
        val timeSp: Float,
        val showTitle: Boolean,
        val showName: Boolean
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
     * boyut da sabit kalıyor; yükseklik bandı hiç değişmiyor, yani kullanıcı dikeyde büyütse de
     * yazı boyutları/boşluklar aynı kalıyordu. Artık liste yalnızca MIN/MAX bilgisi yoksa
     * kullanılır ve asla mevcut boyutun önüne geçmez.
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
     * Boyuta göre uygulanacak plan. Boyut bilinmiyorsa (0) güvenli varsayılan kullanılır.
     * [fontScale]: sistem yazı ölçeği; etiketler kırpılmasın diye boyut buna göre sınırlanır.
     */
    fun plan(widthDp: Int, heightDp: Int, fontScale: Float = 1f): Plan {
        val width = if (widthDp > 0) widthDp else DEFAULT_WIDTH_DP
        val height = if (heightDp > 0) heightDp else DEFAULT_HEIGHT_DP
        val cardWidth = cardWidthDp(width)
        return when (bandFor(height)) {
            HeightBand.SHORT -> Plan(
                band = HeightBand.SHORT,
                cardWidthDp = cardWidth,
                horizontalPaddingDp = HORIZONTAL_PADDING_DP,
                rootVerticalPaddingDp = 5,
                nextCardPaddingDp = 4,
                titleSp = 12f,
                // Kart etiketleri ve sayıları #119'daki okunaklı değerlerinde kalır.
                labelSp = labelSpFor(cardWidth, MIN_LABEL_SP, fontScale),
                nextLabelSp = MIN_LABEL_SP,
                numberSp = 22f,
                timeSp = 20f,
                showTitle = true,
                showName = false
            )
            HeightBand.NORMAL -> Plan(
                band = HeightBand.NORMAL,
                cardWidthDp = cardWidth,
                horizontalPaddingDp = HORIZONTAL_PADDING_DP,
                rootVerticalPaddingDp = 6,
                nextCardPaddingDp = 4,
                titleSp = 13f,
                labelSp = labelSpFor(cardWidth, MIN_LABEL_SP, fontScale),
                nextLabelSp = MIN_LABEL_SP,
                numberSp = 22f,
                timeSp = 24f,
                showTitle = true,
                showName = true
            )
            HeightBand.TALL -> Plan(
                band = HeightBand.TALL,
                cardWidthDp = cardWidth,
                horizontalPaddingDp = HORIZONTAL_PADDING_DP,
                rootVerticalPaddingDp = MAX_ROOT_VERTICAL_PADDING_DP,
                nextCardPaddingDp = MAX_NEXT_CARD_PADDING_DP,
                titleSp = 14f,
                // 11sp yalnızca kart genişliği yetiyorsa: dar genişlikte 10sp'ye iner, kırpılmaz.
                labelSp = labelSpFor(cardWidth, TALL_LABEL_SP, fontScale),
                nextLabelSp = TALL_LABEL_SP,
                numberSp = 26f,
                timeSp = 30f,
                showTitle = true,
                showName = true
            )
        }
    }

    /**
     * İçeriğin kesilmeden sığması için gereken en küçük yükseklik (dp).
     * `minResizeHeight` bu değerlerin en büyüğünden küçük olmamalı; test bunu doğrular.
     */
    fun requiredHeightDp(band: HeightBand): Int = when (band) {
        HeightBand.SHORT -> 130
        HeightBand.NORMAL -> 140
        HeightBand.TALL -> 165
    }
}
