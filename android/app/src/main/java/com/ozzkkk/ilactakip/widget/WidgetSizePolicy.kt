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
 * yüksek bir alan verdiğinde artan yükseklik iki yana eşit "boşluk" olarak dağıtılıyordu. Düzen
 * artık ortalamaz: **artan dikey alanı kartlar emer** (kart satırı `layout_weight=1`, kartlar
 * `match_parent`), böylece boşluk yerine kart tasarımı büyür ve içerik hiçbir boyutta kırpılmaz
 * (ağırlık yalnızca FAZLA alanı böler; yer daraldığında kartlar içerik yüksekliğinde kalır).
 * Kök ve "Sıradaki İlaç" kartı dikey boşlukları bu yüzden küçük ve sınırlıdır.
 *
 * Tasarım kararı: **Alındı / Bekliyor / Alınmadı kartları her boyutta TEK SATIRDA kalır.** Bu yüzden
 * yatay alt sınır, üç kartın etiketleri ve sayıları kesilmeden sığdığı gerçek genişlikten
 * hesaplanır ([MIN_RESIZE_WIDTH_DP]) ve widget bu genişliğin altına indirilemez — sütun sayısı
 * boyuta göre değişmez, alternatif (iki sütunlu) yerleşim yoktur.
 */
object WidgetSizePolicy {

    /** Kartlar her zaman tek satırda: Alındı · Bekliyor · Alınmadı. */
    const val CARD_COLUMNS = 3

    /** Kartlar arası boşluk (düzendeki 4dp kenar boşluklarıyla aynı). */
    const val CARD_GAP_DP = 4

    /** Widget yatay kenar boşluğu (düzendeki 8dp paddingStart/End ile aynı). */
    const val PADDING_DP = 8

    /** Yatay kenar boşluğu: tasarım gereği her boyutta korunur. */
    const val HORIZONTAL_PADDING_DP = PADDING_DP

    /** Kökün dikey kenar boşluğu üst sınırı: fazlası boşluk değil, kartlara gider. */
    const val MAX_ROOT_VERTICAL_PADDING_DP = 8

    /** "Sıradaki İlaç" kartının dikey iç boşluğu üst sınırı: alan gereksiz yükselmez. */
    const val MAX_NEXT_CARD_PADDING_DP = 5

    /** Kartın kendi yatay iç boşluğu (düzendeki 2dp paddingStart/End ile aynı). */
    const val CARD_INNER_PADDING_DP = 2

    /**
     * Bir kartın etiket + sayısının kesilmeden okunabildiği en küçük genişlik.
     * En uzun etiket "ALINMADI": 8 karakter × ~0.6 × 10sp ≈ 48dp; üstüne 2 × 2dp iç boşluk ve 2dp
     * pay → 54dp. Bu değer küçültülemez, aksi hâlde 10sp etiket kırpılır.
     */
    const val MIN_CARD_WIDTH_DP = 54

    /** Bu yüksekliğin altında yazılar küçülür, ilaç adı gizlenir (kartlar tek satırda kalır). */
    const val SHORT_MAX_HEIGHT_DP = 165

    /** Bu yükseklikten sonra içerik büyütülür: boş yeşil alan yerine okunaklı içerik. */
    const val TALL_MIN_HEIGHT_DP = 250

    /** Launcher boyut bildirmezse kullanılan varsayılan (3 hücre geniş, 3 hücre yüksek). */
    const val DEFAULT_WIDTH_DP = 210
    const val DEFAULT_HEIGHT_DP = 180

    /**
     * Yatay alt sınır üç kartın tek satırda kesilmeden sığdığı genişliktir:
     * 3 × 54dp (kart) + 2 × 4dp (ara boşluk) + 2 × 8dp (kenar) = 186dp.
     * `medicine_widget_info.xml` içindeki `minResizeWidth` bununla aynı olmalı (test doğrular).
     */
    const val MIN_RESIZE_WIDTH_DP = CARD_COLUMNS * MIN_CARD_WIDTH_DP +
        (CARD_COLUMNS - 1) * CARD_GAP_DP + 2 * PADDING_DP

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
        val horizontalPaddingDp: Int,
        val rootVerticalPaddingDp: Int,
        val nextCardPaddingDp: Int,
        val titleSp: Float,
        val labelSp: Float,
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

    fun bandFor(heightDp: Int): HeightBand {
        val height = if (heightDp > 0) heightDp else DEFAULT_HEIGHT_DP
        return when {
            height < SHORT_MAX_HEIGHT_DP -> HeightBand.SHORT
            height >= TALL_MIN_HEIGHT_DP -> HeightBand.TALL
            else -> HeightBand.NORMAL
        }
    }

    /** Boyuta göre uygulanacak plan. Boyut bilinmiyorsa (0) güvenli varsayılan kullanılır. */
    fun plan(widthDp: Int, heightDp: Int): Plan {
        val height = if (heightDp > 0) heightDp else DEFAULT_HEIGHT_DP
        return when (bandFor(height)) {
            HeightBand.SHORT -> Plan(
                band = HeightBand.SHORT,
                horizontalPaddingDp = HORIZONTAL_PADDING_DP,
                rootVerticalPaddingDp = 5,
                nextCardPaddingDp = 4,
                titleSp = 12f,
                // Kart etiketleri ve sayıları #119'daki okunaklı değerlerinde kalır.
                labelSp = 10f,
                numberSp = 22f,
                timeSp = 20f,
                showTitle = true,
                showName = false
            )
            HeightBand.NORMAL -> Plan(
                band = HeightBand.NORMAL,
                horizontalPaddingDp = HORIZONTAL_PADDING_DP,
                rootVerticalPaddingDp = 6,
                nextCardPaddingDp = 4,
                titleSp = 13f,
                labelSp = 10f,
                numberSp = 22f,
                timeSp = 24f,
                showTitle = true,
                showName = true
            )
            HeightBand.TALL -> Plan(
                band = HeightBand.TALL,
                horizontalPaddingDp = HORIZONTAL_PADDING_DP,
                rootVerticalPaddingDp = MAX_ROOT_VERTICAL_PADDING_DP,
                nextCardPaddingDp = MAX_NEXT_CARD_PADDING_DP,
                titleSp = 14f,
                labelSp = 11f,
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
