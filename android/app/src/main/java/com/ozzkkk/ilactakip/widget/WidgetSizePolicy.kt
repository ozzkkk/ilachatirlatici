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
 * Bu sınıf ikinci maddenin kurallarını taşır: hangi genişlikte kaç sütun, hangi yükseklikte hangi
 * yazı boyutları, başlık ve ilaç adı gösterilsin mi, kenar boşluğu kaç dp. Düzen dosyasındaki
 * varsayılan değerler NORMAL bantla aynıdır; sağlayıcı bunları boyuta göre çalışma anında ezer.
 */
object WidgetSizePolicy {

    /**
     * Bir sayı kartının (sayı + etiket) kesilmeden okunabildiği en küçük genişlik.
     * En uzun etiket "ALINMADI": 8 karakter × ~0.6 × 10sp ≈ 48dp; 22sp sayı ve 4dp iç boşlukla
     * birlikte 60dp güvenli taban bırakır.
     */
    const val MIN_CARD_WIDTH_DP = 60

    /** Kartlar arası boşluk (düzendeki 4dp kenar boşluklarıyla aynı). */
    const val CARD_GAP_DP = 4

    /** Kenar boşluğu (düzendeki 8dp padding ile aynı). */
    const val PADDING_DP = 8

    const val COLUMNS_WIDE = 3
    const val COLUMNS_NARROW = 2

    /**
     * Bu yüksekliğin altında başlık ve ilaç adı gizlenir, yazılar küçülür.
     * Değer, NORMAL bandın en yüksek yerleşimi (iki sütunlu ızgara ≈ 200dp) ile uyumludur:
     * kısa bant devraldığında içerik her zaman sığar.
     */
    const val SHORT_MAX_HEIGHT_DP = 200

    /** Bu yükseklikten sonra içerik büyütülür: boş yeşil alan yerine okunaklı içerik. */
    const val TALL_MIN_HEIGHT_DP = 250

    /** Launcher boyut bildirmezse kullanılan varsayılan (3 hücre geniş, 3 hücre yüksek). */
    const val DEFAULT_WIDTH_DP = 180
    const val DEFAULT_HEIGHT_DP = 210

    /**
     * `medicine_widget_info.xml` ile birebir aynı olmalı (test bunu doğrular).
     * Alt sınır, içeriğin kesilmeden sığabildiği en küçük boyuttur; altına inilirse metin taşar.
     */
    const val MIN_RESIZE_WIDTH_DP = 150
    const val MIN_RESIZE_HEIGHT_DP = 150

    /** Kart yerleşimi: tek satırda üç kart ya da iki sütunlu ızgara (2 + 1). */
    enum class Arrangement { ROW3, GRID2 }

    /** Yükseklik bandı: içerik yoğunluğunu belirler. */
    enum class HeightBand { SHORT, NORMAL, TALL }

    /** Belirli bir boyut için uygulanacak somut görünüm değerleri. */
    data class Plan(
        val arrangement: Arrangement,
        val band: HeightBand,
        val columns: Int,
        val paddingDp: Int,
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

    /** Üç kartın her biri en az [MIN_CARD_WIDTH_DP] olabiliyorsa üç sütun, yoksa iki sütun. */
    fun columnsFor(widthDp: Int): Int {
        val width = if (widthDp > 0) widthDp else DEFAULT_WIDTH_DP
        return if (cardWidthDp(width, COLUMNS_WIDE) >= MIN_CARD_WIDTH_DP) COLUMNS_WIDE else COLUMNS_NARROW
    }

    /** Sütun sayısına göre tek kartın genişliği (dp). */
    fun cardWidthDp(widthDp: Int, columns: Int): Float {
        val count = columns.coerceAtLeast(1)
        val gaps = CARD_GAP_DP * (count - 1)
        return (widthDp - 2f * PADDING_DP - gaps) / count
    }

    fun arrangementFor(widthDp: Int): Arrangement =
        if (columnsFor(widthDp) == COLUMNS_NARROW) Arrangement.GRID2 else Arrangement.ROW3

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
        val width = if (widthDp > 0) widthDp else DEFAULT_WIDTH_DP
        val height = if (heightDp > 0) heightDp else DEFAULT_HEIGHT_DP
        val columns = columnsFor(width)
        val band = bandFor(height)
        val arrangement = if (columns == COLUMNS_NARROW) Arrangement.GRID2 else Arrangement.ROW3
        return when (band) {
            HeightBand.SHORT -> Plan(
                arrangement = arrangement,
                band = band,
                columns = columns,
                paddingDp = 6,
                titleSp = 11f,
                labelSp = 9f,
                numberSp = 18f,
                timeSp = 20f,
                showTitle = false,
                showName = false
            )
            HeightBand.NORMAL -> Plan(
                arrangement = arrangement,
                band = band,
                columns = columns,
                paddingDp = PADDING_DP,
                titleSp = 13f,
                labelSp = 10f,
                numberSp = 22f,
                timeSp = 24f,
                showTitle = true,
                showName = true
            )
            HeightBand.TALL -> Plan(
                arrangement = arrangement,
                band = band,
                columns = columns,
                paddingDp = 10,
                titleSp = 14f,
                labelSp = 11f,
                numberSp = 26f,
                timeSp = 32f,
                showTitle = true,
                showName = true
            )
        }
    }

    /**
     * İçeriğin kesilmeden sığması için gereken en küçük yükseklik (dp) — iki sütunlu ızgara
     * en yüksek yerleşimdir. `minResizeHeight` bu değerin altına inmemeli.
     */
    fun requiredHeightDp(arrangement: Arrangement, band: HeightBand): Int = when (band) {
        HeightBand.SHORT -> if (arrangement == Arrangement.GRID2) 150 else 110
        HeightBand.NORMAL -> if (arrangement == Arrangement.GRID2) 200 else 150
        HeightBand.TALL -> if (arrangement == Arrangement.GRID2) 235 else 180
    }
}
