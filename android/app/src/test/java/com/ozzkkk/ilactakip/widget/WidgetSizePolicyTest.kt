package com.ozzkkk.ilactakip.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Widget boyutlandırma kuralları (Issue #120).
 * Amaç: yatay/dikey boyutlandırma gerçekten çalışsın, içerik yeni alana uysun, hiçbir boyutta
 * metin kesilmesin/taşmasın. Tasarım kararı gereği Alındı / Bekliyor / Alınmadı kartları
 * **her boyutta tek satırda** kalır — iki sütunlu yerleşim yoktur.
 */
class WidgetSizePolicyTest {

    // --- Yatay: tek satır, üç kart ---

    @Test
    fun cardsAlwaysStayInASingleRow() {
        // Sütun sayısı boyuta göre değişmez; her zaman üç kart tek satırda.
        assertEquals(3, WidgetSizePolicy.CARD_COLUMNS)
        for (width in WidgetSizePolicy.MIN_RESIZE_WIDTH_DP..600) {
            assertTrue(
                "genişlik ${width}dp üç kart için yer bırakmalı",
                WidgetSizePolicy.cardWidthDp(width) > 0f
            )
        }
    }

    @Test
    fun cardWidthNeverDropsBelowReadabilityFloor() {
        // Ulaşılabilir tüm genişliklerde kart en az MIN_CARD_WIDTH_DP olmalı.
        for (width in WidgetSizePolicy.MIN_RESIZE_WIDTH_DP..600) {
            val cardWidth = WidgetSizePolicy.cardWidthDp(width)
            assertTrue(
                "genişlik ${width}dp, kart ${cardWidth}dp okunabilirlik tabanının altında",
                cardWidth >= WidgetSizePolicy.MIN_CARD_WIDTH_DP
            )
        }
    }

    @Test
    fun minimumResizeWidthIsExactlyThreeReadableCards() {
        // Yatay alt sınır, üç kartın tek satırda kesilmeden sığdığı gerçek genişlik olmalı:
        // 3 × kart + 2 × ara boşluk + 2 × kenar boşluğu.
        val needed = WidgetSizePolicy.CARD_COLUMNS * WidgetSizePolicy.MIN_CARD_WIDTH_DP +
            (WidgetSizePolicy.CARD_COLUMNS - 1) * WidgetSizePolicy.CARD_GAP_DP +
            2 * WidgetSizePolicy.PADDING_DP
        assertEquals(
            "yatay alt sınır formülden gelmeli, elle yazılmamalı",
            needed,
            WidgetSizePolicy.MIN_RESIZE_WIDTH_DP
        )
        assertTrue(
            "alt sınırda kart tam olarak ${WidgetSizePolicy.MIN_CARD_WIDTH_DP}dp olmalı",
            WidgetSizePolicy.cardWidthDp(WidgetSizePolicy.MIN_RESIZE_WIDTH_DP) ==
                WidgetSizePolicy.MIN_CARD_WIDTH_DP.toFloat()
        )
    }

    @Test
    fun longestLabelIsAlinmadiAtMeasuredWidth() {
        // Tahmin değil ölçüm: Roboto Bold hmtx advance toplamı (fontTools, upem 2048).
        //   ALINMADI 4.7021 em → 10sp'de 47.02dp (en uzun), 11sp'de 51.72dp
        //   BEKLİYOR 4.6152 em → 10sp'de 46.15dp
        //   ALINDI   3.1533 em → 10sp'de 31.53dp
        assertNear(4.7021f, WidgetSizePolicy.LONGEST_LABEL_EM, 0.001f)
        assertNear(47.02f, WidgetSizePolicy.labelWidthDp(10f), 0.05f)
        assertNear(51.72f, WidgetSizePolicy.labelWidthDp(11f), 0.05f)
        assertTrue(
            "ALINMADI kart genişliğinin tek kısıtı olmalı",
            WidgetSizePolicy.LONGEST_LABEL_EM > 4.6152f && WidgetSizePolicy.LONGEST_LABEL_EM > 3.1533f
        )
    }

    @Test
    fun readabilityFloorDerivesFromMeasurement() {
        // Tek kaynak: ceil(47.02) + 2 × 1dp iç boşluk + 2dp pay = 52dp.
        val expected = kotlin.math.ceil(WidgetSizePolicy.labelWidthDp(WidgetSizePolicy.MIN_LABEL_SP))
            .toInt() + 2 * WidgetSizePolicy.CARD_INNER_PADDING_DP +
            WidgetSizePolicy.CARD_TEXT_SAFETY_DP
        assertEquals(
            "kart tabanı ölçümden türetilmeli, elle yazılmamalı",
            expected,
            WidgetSizePolicy.MIN_CARD_WIDTH_DP
        )
        val available = WidgetSizePolicy.MIN_CARD_WIDTH_DP -
            2 * WidgetSizePolicy.CARD_INNER_PADDING_DP
        assertTrue(
            "en dar kartta en uzun etikete yer: ${available}dp ≥ ${WidgetSizePolicy.labelWidthDp(10f)}dp",
            available >= WidgetSizePolicy.labelWidthDp(WidgetSizePolicy.MIN_LABEL_SP)
        )
    }

    // --- Gerçek varsayılan boyut: 3 × 2 hücre (Issue #123) ---

    // --- 1. satır: etiket + saat yan yana, ölçüme dayalı, kırpılmadan ---

    @Test
    fun firstRowFitsWithoutClippingAtEveryWidth() {
        // "SIRADAKİ İLAÇ" (6.8755 em) + boşluk (6dp) + saat (2.5771 em) kullanılabilir genişliğe
        // SIĞMALI; sığmıyorsa etiket/saat küçülür ama asla tabanların altına inmez.
        for (scale in listOf(1f, 1.3f, 2f)) {
            for (width in WidgetSizePolicy.MIN_RESIZE_WIDTH_DP..600 step 3) {
                for (desired in listOf(
                    WidgetSizePolicy.MIN_LABEL_SP to 24f,
                    WidgetSizePolicy.MIN_LABEL_SP to 26f,
                    WidgetSizePolicy.TALL_LABEL_SP to 30f
                )) {
                    val (label, clock) = WidgetSizePolicy.firstRowSpFor(width, desired.first, desired.second, scale)
                    val needed = WidgetSizePolicy.NEXT_LABEL_TEXT_EM * label * scale +
                        WidgetSizePolicy.CLOCK_GAP_DP +
                        WidgetSizePolicy.CLOCK_TEXT_EM * clock * scale
                    val available = width - 2 * WidgetSizePolicy.PADDING_DP -
                        2 * WidgetSizePolicy.HORIZONTAL_PADDING_DP
                    assertTrue(
                        "genişlik $width, ölçek $scale: gereken ${needed}dp ≤ ${available}dp",
                        needed <= available + 0.001f
                    )
                    // Etiket ya tabanın üstünde ya da aşırı ölçekte tamamen gizli (0f).
                    assertTrue(
                        "etiket tabanın altına inmemeli (${label}sp)",
                        label >= WidgetSizePolicy.MIN_LAYOUT_LABEL_SP || label == 0f
                    )
                    assertTrue(
                        "saat tabanın altına inmemeli (${clock}sp)",
                        clock >= WidgetSizePolicy.MIN_CLOCK_SP
                    )
                }
            }
        }
    }

    @Test
    fun extremeFontScaleHidesLabelInsteadOfClipping() {
        // ×2.0 gibi aşırı ölçekte en dar genişlikte etiket sığmaz: kırpılmak yerine gizlenir,
        // saat okunaklı kalır.
        val (label, clock) = WidgetSizePolicy.firstRowSpFor(
            WidgetSizePolicy.MIN_RESIZE_WIDTH_DP, 10f, 26f, 2f
        )
        assertEquals("etiket gizlenir", 0f, label)
        assertTrue("saat tabanın üstünde kalır (${clock}sp)", clock >= WidgetSizePolicy.MIN_CLOCK_SP)
        // ×1.0 ve ×1.3 gibi normal ölçeklerde etiket her zaman görünür.
        for (scale in listOf(1f, 1.3f)) {
            val (visibleLabel, _) = WidgetSizePolicy.firstRowSpFor(
                WidgetSizePolicy.MIN_RESIZE_WIDTH_DP, 10f, 26f, scale
            )
            assertTrue("ölçek $scale: etiket görünür (${visibleLabel}sp)", visibleLabel > 0f)
        }
    }

    @Test
    fun firstRowKeepsDesignedSizesWhenWidthIsEnough() {
        // Yeterli genişlikte tasarım değerleri korunur (gereksiz küçültme yok).
        assertEquals(10f to 26f, WidgetSizePolicy.firstRowSpFor(260, 10f, 26f))
        assertEquals(11f to 30f, WidgetSizePolicy.firstRowSpFor(260, 11f, 30f))
        // En dar boyutta bile saat okunaklı kalır (≥ 18sp) ve etiket 8sp'nin altına inmez.
        val (label, clock) = WidgetSizePolicy.firstRowSpFor(
            WidgetSizePolicy.MIN_RESIZE_WIDTH_DP, 10f, 26f, 1.3f
        )
        assertTrue("dar + büyük yazıda etiket $label sp", label >= 8f)
        assertTrue("dar + büyük yazıda saat $clock sp", clock >= WidgetSizePolicy.MIN_CLOCK_SP)
    }

    @Test
    fun planUsesFirstRowMeasurement() {
        // Plan, ilk satır boyutlarını ölçüme dayalı seçiciden alır (sabit 10sp/24sp değil).
        for (height in WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP..700 step 1) {
            val plan = WidgetSizePolicy.plan(WidgetSizePolicy.DEFAULT_WIDTH_DP, height)
            val expected = WidgetSizePolicy.firstRowSpFor(
                WidgetSizePolicy.DEFAULT_WIDTH_DP,
                plan.nextLabelSp,
                plan.timeSp
            )
            assertEquals("yükseklik ${height}dp: etiket", expected.first, plan.nextLabelSp)
            assertEquals("yükseklik ${height}dp: saat", expected.second, plan.timeSp)
        }
    }

    @Test
    fun targetCellSizeIsThreeByTwo() {
        assertEquals(WidgetSizePolicy.CARD_COLUMNS, WidgetSizePolicy.TARGET_COLUMNS)
        // 2 satır: varsayılan yükseklik 120dp'lik satırlarda tam 2 hücre olmalı.
        assertEquals(WidgetSizePolicy.TARGET_ROWS, WidgetSizePolicy.cellsFor(WidgetSizePolicy.DEFAULT_HEIGHT_DP, 120))
    }

    @Test
    fun defaultWidthFillsThreeColumnsOnOneUiGrid() {
        // One UI hücre genişliği ~60-72dp; boyut YUKARI yuvarlandığı için 3 sütun çıkmalı.
        for (cell in 60..72) {
            assertEquals(
                "hücre ${cell}dp: varsayılan genişlik 3 sütun olmalı",
                WidgetSizePolicy.TARGET_COLUMNS,
                WidgetSizePolicy.cellsFor(WidgetSizePolicy.DEFAULT_WIDTH_DP, cell)
            )
        }
    }

    @Test
    fun oldDefaultWidthWasRoundingUpToFourColumns() {
        // Kök neden: 210dp, ~65dp hücrelerde yukarı yuvarlanıp 4 sütun yer kaplıyordu.
        assertEquals(4, WidgetSizePolicy.cellsFor(210, 65))
        assertEquals(3, WidgetSizePolicy.cellsFor(WidgetSizePolicy.DEFAULT_WIDTH_DP, 65))
    }

    @Test
    fun defaultHeightFillsTwoRowsOnOneUiGrid() {
        // Tur 57 (#121): varsayılan 200dp. 5 satırlı ızgaralarda (hücre 120-150dp) yukarı
        // yuvarlanıp 2 satır olmalı.
        for (cell in 120..150) {
            assertEquals(
                "hücre yüksekliği ${cell}dp: varsayılan yükseklik 2 satır olmalı",
                WidgetSizePolicy.TARGET_ROWS,
                WidgetSizePolicy.cellsFor(WidgetSizePolicy.DEFAULT_HEIGHT_DP, cell)
            )
        }
        // 4 satırlı ızgaralarda (hücre ≥ 200dp) 200dp tek satıra yuvarlanır; orada tek satırın
        // kendisi içerikten büyük olduğu için kırpma olmaz (aşağıdaki test bunu doğrular).
        for (cell in 200..215) {
            assertEquals(
                "hücre yüksekliği ${cell}dp: varsayılan yükseklik 1 satır",
                1,
                WidgetSizePolicy.cellsFor(WidgetSizePolicy.DEFAULT_HEIGHT_DP, cell)
            )
        }
    }

    /** AOSP Launcher3 `getSpan`: çerçeve değerini hücreye yuvarlar (dolgu + boşluk dahil). */
    private fun aospSpan(sizeDp: Int, cellDp: Int, spacingDp: Int = 8, paddingDp: Int = 16): Int =
        kotlin.math.ceil(
            (sizeDp + paddingDp + spacingDp).toDouble() / (cellDp + spacingDp)
        ).toInt()

    @Test
    fun measuredGridDefaultIsTwoRowsInsteadOfThree() {
        // Cihaz ölçümü (Tur 56/57, #121): çerçeve 340dp / dikey en küçük 220dp → hücre ≈113dp.
        // Eski 220dp varsayılan bu ızgarada 3 satıra (≈340dp) yuvarlanıyordu; 200dp 2 satırdır.
        assertEquals(3, aospSpan(220, 113))
        assertEquals(WidgetSizePolicy.TARGET_ROWS, aospSpan(WidgetSizePolicy.DEFAULT_HEIGHT_DP, 113))
        // Alt sınır (minResizeHeight = 150dp) aynı ızgarada 2 satır: 1 satıra inilmez.
        assertEquals(WidgetSizePolicy.TARGET_ROWS, aospSpan(WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP, 113))
        // 1 satır ≈ hücre − dolgu = 97dp < içerik (123dp): alt sınırın 1 satıra inmemesi doğru.
        val oneRowFrameDp = 113 - 16
        assertTrue(
            "1 satırlık çerçeve ($oneRowFrameDp dp) içeriğe yetmemeli",
            oneRowFrameDp < WidgetSizePolicy.requiredHeightDp(WidgetSizePolicy.HeightBand.SHORT)
        )
        // 4 satırlı ızgarada tek satır kırpmaz: hücre yüksekliği (≥200dp) içerikten büyük.
        assertTrue(200 >= WidgetSizePolicy.requiredHeightDp(WidgetSizePolicy.bandFor(WidgetSizePolicy.DEFAULT_HEIGHT_DP)))
    }

    @Test
    fun threeByTwoSizeHoldsAllContentWithoutClipping() {
        // 3 × 2 hücrenin One UI'daki yaklaşık karşılığı (~190 × ~260dp) içeriği kesmeden taşımalı.
        val width = 190
        val height = 260
        assertEquals(WidgetSizePolicy.TARGET_COLUMNS, WidgetSizePolicy.cellsFor(width, 65))
        assertEquals(WidgetSizePolicy.TARGET_ROWS, WidgetSizePolicy.cellsFor(height, 130))
        val plan = WidgetSizePolicy.plan(width, height)
        assertTrue("ilk satırda ilaç adı ve saat olmalı", plan.nameSp > 0f && plan.timeSp > 0f)
        assertTrue(
            "3 × 2 boyutunda içerik sığmalı",
            WidgetSizePolicy.requiredHeightDp(plan.band) <= height
        )
        assertTrue(
            "3 × 2 boyutunda üç kart okunabilir",
            WidgetSizePolicy.cardWidthDp(width) >= WidgetSizePolicy.MIN_CARD_WIDTH_DP
        )
    }

    @Test
    fun defaultWidthKeepsThreeCardsReadable() {
        val card = WidgetSizePolicy.cardWidthDp(WidgetSizePolicy.DEFAULT_WIDTH_DP)
        assertTrue("varsayılan genişlikte kart ${card}dp", card >= WidgetSizePolicy.MIN_CARD_WIDTH_DP)
        val available = card - 2 * WidgetSizePolicy.CARD_INNER_PADDING_DP
        assertTrue(
            "varsayılan genişlikte en uzun etiket (${WidgetSizePolicy.labelWidthDp(10f)}dp) " +
                "için yer: ${available}dp",
            available >= WidgetSizePolicy.labelWidthDp(WidgetSizePolicy.MIN_LABEL_SP)
        )
        // 11sp (uzun bant) varsayılan 180dp genişlikte sığmaz → etiket sınırlanır (kırpılmaz).
        assertTrue(
            "180dp genişlikte 11sp sığmaz, bu yüzden sınırlama gerekir",
            available < WidgetSizePolicy.labelWidthDp(WidgetSizePolicy.TALL_LABEL_SP)
        )
    }

    // --- Issue #125: kart yüksekliği içerikle sınırlı ---

    @Test
    fun cardVerticalPaddingKeepsBoxesTight() {
        // Kart kutusu = sayı + etiket + 2 × CARD_VERTICAL_PADDING_DP; keyfî dikey pay yok.
        assertTrue(
            "kart dikey boşluğu küçük olmalı (${WidgetSizePolicy.CARD_VERTICAL_PADDING_DP}dp)",
            WidgetSizePolicy.CARD_VERTICAL_PADDING_DP <= 2
        )
        assertTrue(
            "kart dikey boşluğu yatay iç boşluktan büyük olmamalı",
            WidgetSizePolicy.CARD_VERTICAL_PADDING_DP <= WidgetSizePolicy.CARD_INNER_PADDING_DP + 1
        )
    }

    @Test
    fun cardBoxHeightIsContentSizedInEveryBand() {
        // Satır yüksekliği planla büyüse de kart kutusu içerik yüksekliğinde kalır:
        // kart içeriği = sayı satırı + etiket satırı + 2 × dikey boşluk (+ 0 satır aralığı).
        for (height in WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP..700 step 5) {
            val plan = WidgetSizePolicy.plan(WidgetSizePolicy.DEFAULT_WIDTH_DP, height)
            val cardContent = (plan.numberSp + plan.labelSp) * WidgetSizePolicy.LINE_HEIGHT_FACTOR +
                2 * WidgetSizePolicy.CARD_VERTICAL_PADDING_DP
            assertTrue(
                "yükseklik ${height}dp: kart içeriği ${cardContent}dp, band gereksinimi " +
                    "${WidgetSizePolicy.requiredHeightDp(plan.band)}dp",
                cardContent < WidgetSizePolicy.requiredHeightDp(plan.band)
            )
        }
    }

    @Test
    fun minimumHeightFitsCompactCardsWithSlack() {
        // minResizeHeight, kompakt kartlarla içeriğin sığdığı en küçük yüksekliğin üzerinde
        // (rastgele küçültme yok) ama gereksiz büyük de değil: en fazla +%30 pay.
        val needed = WidgetSizePolicy.requiredHeightDp(WidgetSizePolicy.HeightBand.SHORT)
        assertTrue(
            "minResizeHeight ${WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP}dp ≥ gereken ${needed}dp",
            WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP >= needed
        )
        assertTrue(
            "minResizeHeight gereğinden çok büyük olmamalı (≤ %30 pay)",
            WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP <= (needed * 1.3f).toInt()
        )
    }

    // --- Kesin 3 × 2 yerleşim: iki satır, başka satır yok, içerik gerçekten uygulanıyor ---

    @Test
    fun requiredHeightComesFromTheAppliedPlan() {
        // Elle yazılmış yükseklik sabiti yok: gereksinim, en büyük yazı ölçeğinde ölçülen
        // içerik yüksekliğinin yukarı yuvarlanmış hâli olmalı.
        for (band in WidgetSizePolicy.HeightBand.values()) {
            val measured = WidgetSizePolicy.contentHeightDp(band, WidgetSizePolicy.MAX_FONT_SCALE)
            val expected = kotlin.math.ceil(measured.toDouble()).toInt()
            assertEquals(
                "$band: requiredHeight = ceil(contentHeight @ ${WidgetSizePolicy.MAX_FONT_SCALE}×)",
                expected,
                WidgetSizePolicy.requiredHeightDp(band)
            )
            assertTrue(
                "$band: büyük yazı ölçeğinde içerik 1× ölçümden yüksek olmalı",
                measured > WidgetSizePolicy.contentHeightDp(band, 1f)
            )
        }
    }

    @Test
    fun contentGrowsWithTheBandButStaysAffordable() {
        val short = WidgetSizePolicy.contentHeightDp(WidgetSizePolicy.HeightBand.SHORT, 1f)
        val normal = WidgetSizePolicy.contentHeightDp(WidgetSizePolicy.HeightBand.NORMAL, 1f)
        val tall = WidgetSizePolicy.contentHeightDp(WidgetSizePolicy.HeightBand.TALL, 1f)
        assertTrue("SHORT < NORMAL", short < normal)
        assertTrue("NORMAL < TALL", normal < tall)
        // İki satırlık yerleşim (etiket + ad + saat, üç kart) ~100dp'ye sığar; abartılı değil.
        assertTrue("kısa bant içeriği ~100dp (${short}dp)", short in 90f..120f)
    }

    @Test
    fun everyReachableHeightFitsItsBandContent() {
        // Küçültmede kırpılma olmaz: alt sınırdan itibaren her yükseklikte bandın içeriği sığar.
        for (height in WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP..800 step 1) {
            val plan = WidgetSizePolicy.plan(WidgetSizePolicy.DEFAULT_WIDTH_DP, height)
            assertTrue(
                "yükseklik ${height}dp (${plan.band}): içerik " +
                    "${WidgetSizePolicy.requiredHeightDp(plan.band)}dp sığmalı",
                WidgetSizePolicy.requiredHeightDp(plan.band) <= height
            )
        }
    }

    @Test
    fun variantSizesAlwaysStartWithTheCurrentSize() {
        // Boyut değişikliği ekrana yazılabilsin: mevcut boyut ilk varyant olmalı, tekrar yok.
        val current = 203 to 260
        val candidates = listOf(190 to 180, current, 276 to 220, 0 to 500)
        val variants = WidgetSizePolicy.variantSizes(current, candidates)
        assertEquals("mevcut boyut ilk sırada", current, variants.first())
        assertEquals("geçersiz/tekrar eden boyut yok", variants.distinct(), variants)
        assertTrue("geçersiz boyut atılır", variants.none { it.first <= 0 || it.second <= 0 })
        assertEquals("geçerli varyant sayısı", 3, variants.size)
        // Çok aday gelirse liste MAX_VARIANTS ile sınırlanır (parcel/bellek maliyeti sınırlı).
        val many = (1..20).map { 180 to 140 + it * 10 }
        assertEquals(
            "varyant sayısı sınırlı",
            WidgetSizePolicy.MAX_VARIANTS,
            WidgetSizePolicy.variantSizes(current, many).size
        )
        // Her varyant kendi yüksekliğine göre plan üretir: bant ve saat boyutu farklı olmalı.
        val bands = variants.map { WidgetSizePolicy.plan(it.first, it.second).band }.distinct()
        assertTrue("varyantlar farklı bantlara düşmeli: $bands", bands.size >= 2)
        val clocks = variants.map { WidgetSizePolicy.plan(it.first, it.second).timeSp }.distinct()
        assertTrue("saat boyutu boyuta göre değişmeli: $clocks", clocks.size >= 2)
    }

    @Test
    fun variantSizesClampToPolicyFloor() {
        // Launcher küçük bir aday bildirse bile varyant içeriği kırpmaz: taban uygulanır.
        val variants = WidgetSizePolicy.variantSizes(
            current = 203 to 260,
            candidates = listOf(100 to 100, 120 to 260)
        )
        assertTrue(
            "tüm varyantlar tabanın üstünde: $variants",
            variants.all {
                it.first >= WidgetSizePolicy.MIN_RESIZE_WIDTH_DP &&
                    it.second >= WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP
            }
        )
        // 100×100 → 178×150, 120×260 → 178×260: ikisi de geçerli, tekrar yok.
        assertEquals(listOf(203 to 260, 178 to 150, 178 to 260), variants)
    }

    @Test
    fun variantSizesRespectsCustomLimit() {
        val current = 203 to 260
        val variants = WidgetSizePolicy.variantSizes(current, listOf(190 to 180, 276 to 220), max = 2)
        assertEquals(2, variants.size)
        assertTrue(WidgetSizePolicy.variantSizes(current, emptyList()).size == 1)
    }

    @Test
    fun resizeFloorStaysBelowDefaultSize() {
        // minResize* > min* olursa Android o alanı yok sayar (küçültme yine imkânsız olur).
        // Varsayılan boyut: 180 × 200dp (medicine_widget_info.xml, Tur 57) → One UI'da 3 × 2 hücre.
        // 180dp = 3 hücre × 60dp (en dar One UI hücresi); 200dp = iki satırlık içerik + pay.
        assertEquals(
            WidgetSizePolicy.TARGET_COLUMNS * 60,
            WidgetSizePolicy.DEFAULT_WIDTH_DP
        )
        // 180dp, en büyük One UI satırında (150dp) hâlâ 2 hücre olmalı.
        assertEquals(
            WidgetSizePolicy.TARGET_ROWS,
            WidgetSizePolicy.cellsFor(WidgetSizePolicy.DEFAULT_HEIGHT_DP, 150)
        )
        assertTrue(WidgetSizePolicy.MIN_RESIZE_WIDTH_DP < WidgetSizePolicy.DEFAULT_WIDTH_DP)
        assertTrue(WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP < WidgetSizePolicy.DEFAULT_HEIGHT_DP)
    }

    // --- Dikey: bantlar ---

    @Test
    fun heightBandsFollowThresholds() {
        assertEquals(WidgetSizePolicy.HeightBand.SHORT, WidgetSizePolicy.bandFor(120))
        assertEquals(
            WidgetSizePolicy.HeightBand.SHORT,
            WidgetSizePolicy.bandFor(WidgetSizePolicy.SHORT_MAX_HEIGHT_DP - 1)
        )
        assertEquals(
            WidgetSizePolicy.HeightBand.NORMAL,
            WidgetSizePolicy.bandFor(WidgetSizePolicy.SHORT_MAX_HEIGHT_DP)
        )
        assertEquals(
            WidgetSizePolicy.HeightBand.NORMAL,
            WidgetSizePolicy.bandFor(WidgetSizePolicy.TALL_MIN_HEIGHT_DP - 1)
        )
        assertEquals(
            WidgetSizePolicy.HeightBand.TALL,
            WidgetSizePolicy.bandFor(WidgetSizePolicy.TALL_MIN_HEIGHT_DP)
        )
    }

    @Test
    fun cardLabelsAndNumbersKeepIssue119SizesAtSmallHeights() {
        // Kısa boyutta da kartlar tek satırda ve #119'un okunaklı boyutlarıyla kalır.
        val short = WidgetSizePolicy.plan(190, 150)
        assertEquals(WidgetSizePolicy.HeightBand.SHORT, short.band)
        assertEquals(WidgetSizePolicy.MIN_LABEL_SP, short.labelSp)
        assertTrue(
            "kart sayıları #119 aralığında (22sp normal, 26sp uzun)",
            short.numberSp == 22f && short.numberSp <= 26f
        )
    }

    @Test
    fun shortBandKeepsNameAndOnlyShrinksClock() {
        // Kesin 3 × 2: ilaç adı HER boyutta görünür (ilk satırda tam genişlikte durur, kırpılmaz).
        val short = WidgetSizePolicy.plan(180, WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP)
        val normal = WidgetSizePolicy.plan(180, WidgetSizePolicy.DEFAULT_HEIGHT_DP)
        assertEquals(WidgetSizePolicy.HeightBand.SHORT, short.band)
        assertEquals(WidgetSizePolicy.HeightBand.NORMAL, normal.band)
        assertTrue("kısa boyutta da ilaç adı görünür", short.nameSp > 0f)
        assertEquals("ad, etiketin 2sp üstünde", short.labelSp + WidgetSizePolicy.NAME_SP_ABOVE_LABEL, short.nameSp)
        assertTrue("kısa bant saat metni küçülür", short.timeSp < normal.timeSp)
        assertTrue(
            "kısa bant dikey boşluğu daha dar",
            short.rootVerticalPaddingDp < normal.rootVerticalPaddingDp
        )
        assertEquals("kart etiketleri aynı kalır", normal.labelSp, short.labelSp)
        assertEquals("kart sayıları aynı kalır", normal.numberSp, short.numberSp)
    }

    @Test
    fun tallBandEnlargesContentInsteadOfLeavingEmptySpace() {
        // Geniş + uzun: etiket 11sp'ye çıkar (yer var).
        val tall = WidgetSizePolicy.plan(260, 320)
        val normal = WidgetSizePolicy.plan(260, 180)
        assertEquals(WidgetSizePolicy.HeightBand.TALL, tall.band)
        assertTrue("uzun bantta saat büyür", tall.timeSp > normal.timeSp)
        assertTrue("uzun bantta sayılar büyür", tall.numberSp > normal.numberSp)
        assertTrue("genişken uzun bantta etiket büyür", tall.labelSp > normal.labelSp)
        assertEquals(WidgetSizePolicy.TALL_LABEL_SP, tall.labelSp)
        assertTrue("uzun bantta da ilaç adı ve saat aynı satırda", tall.nameSp > 0f && tall.timeSp > 0f)
    }

    @Test
    fun tallBandKeepsLabelsReadableWhenWidthIsNarrow() {
        // Dar + uzun: 11sp karta sığmaz → etiket 10sp'de kalır, kırpılmaz (52dp < 53.7dp gerekli).
        val narrowTall = WidgetSizePolicy.plan(WidgetSizePolicy.MIN_RESIZE_WIDTH_DP, 320)
        assertEquals(WidgetSizePolicy.HeightBand.TALL, narrowTall.band)
        assertEquals(WidgetSizePolicy.MIN_LABEL_SP, narrowTall.labelSp)
        assertTrue(
            "dar uzun bantta etiket sığmalı",
            WidgetSizePolicy.labelWidthDp(narrowTall.labelSp) + 2 * WidgetSizePolicy.CARD_INNER_PADDING_DP <=
                narrowTall.cardWidthDp + 0.001f
        )
    }

    @Test
    fun shortNormalAndTallBandsAllKeepIssue119CardSizes() {
        val widths = listOf(
            WidgetSizePolicy.MIN_RESIZE_WIDTH_DP,
            WidgetSizePolicy.DEFAULT_WIDTH_DP,
            260,
            400
        )
        val bands = mapOf(
            WidgetSizePolicy.HeightBand.SHORT to 150,
            WidgetSizePolicy.HeightBand.NORMAL to 180,
            WidgetSizePolicy.HeightBand.TALL to 320
        )
        for ((band, height) in bands) {
            for (width in widths) {
                val plan = WidgetSizePolicy.plan(width, height)
                assertEquals("genişlik ${width}dp yükseklik ${height}dp bant", band, plan.band)
                assertTrue(
                    "sayı boyutu #119 değerinde kalmalı (${width}×${height})",
                    plan.numberSp == 22f || plan.numberSp == 26f
                )
                assertTrue(
                    "etiket en az 10sp (${width}×${height})",
                    plan.labelSp >= WidgetSizePolicy.MIN_LABEL_SP
                )
                assertEquals(
                    "etiket kart genişliğine sığmalı (${width}×${height})",
                    WidgetSizePolicy.cardWidthDp(width),
                    plan.cardWidthDp
                )
            }
        }
    }

    @Test
    fun labelNeverClippedAtAnyReachableWidthOrFontScale() {
        // Kırpılma yasağı: ulaşılabilir her genişlik × her bant × yaygın yazı ölçekleri.
        val heights = listOf(150, 180, 320)
        for (fontScale in listOf(1.0f, 1.15f, 1.3f, 0.85f)) {
            for (width in WidgetSizePolicy.MIN_RESIZE_WIDTH_DP..600) {
                for (height in heights) {
                    val plan = WidgetSizePolicy.plan(width, height, fontScale)
                    val need = WidgetSizePolicy.labelWidthDp(plan.labelSp) * fontScale +
                        2 * WidgetSizePolicy.CARD_INNER_PADDING_DP
                    assertTrue(
                        "${width}×${height} fontScale=$fontScale: etiket ${need}dp, kart ${plan.cardWidthDp}dp",
                        need <= plan.cardWidthDp + 0.001f
                    )
                    assertTrue(
                        "${width}×${height} fontScale=$fontScale: etiket alt sınırın altına inmemeli",
                        plan.labelSp >= WidgetSizePolicy.MIN_LAYOUT_LABEL_SP
                    )
                }
            }
        }
    }

    @Test
    fun largeFontScaleShrinksLabelsInsteadOfClipping() {
        val scale = 1.3f
        val plan = WidgetSizePolicy.plan(WidgetSizePolicy.MIN_RESIZE_WIDTH_DP, 180, scale)
        assertTrue(
            "büyük yazı ölçeğinde etiket küçülmeli (${plan.labelSp}sp)",
            plan.labelSp < WidgetSizePolicy.MIN_LABEL_SP
        )
        assertTrue(plan.labelSp >= WidgetSizePolicy.MIN_LAYOUT_LABEL_SP)
        // Geniş widget'ta aynı ölçekte 10sp rahat sığar.
        assertEquals(
            WidgetSizePolicy.MIN_LABEL_SP,
            WidgetSizePolicy.plan(360, 180, scale).labelSp
        )
    }

    // --- İçerik sığma garantisi (kesilme/taşma yok) ---

    @Test
    fun contentFitsAtMinimumResizeSize() {
        val plan = WidgetSizePolicy.plan(
            WidgetSizePolicy.MIN_RESIZE_WIDTH_DP,
            WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP
        )
        assertEquals(WidgetSizePolicy.HeightBand.SHORT, plan.band)
        assertTrue(
            "en küçük boyutta içerik sığmalı",
            WidgetSizePolicy.requiredHeightDp(plan.band) <= WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP
        )
    }

    @Test
    fun contentFitsAcrossReachableSizes() {
        // Ulaşılabilir her boyut için gereken yükseklik, elde olan yüksekliği aşmamalı.
        for (width in WidgetSizePolicy.MIN_RESIZE_WIDTH_DP..600 step 10) {
            for (height in WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP..700 step 10) {
                val plan = WidgetSizePolicy.plan(width, height)
                val needed = WidgetSizePolicy.requiredHeightDp(plan.band)
                assertTrue(
                    "genişlik ${width}dp yükseklik ${height}dp: gereken ${needed}dp",
                    needed <= height
                )
            }
        }
    }

    // --- Üst/alt ölü boşluk (Issue #122) ---

    @Test
    fun verticalPaddingStaysSmallAtEveryHeight() {
        // Üst/alt yeşil boşluk kökün dikey kenar boşluğundan gelir: her boyutta küçük ve
        // yatay boşluktan büyük olmamalı (fazlası boşluk değil, kartlara gider).
        for (height in WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP..700 step 5) {
            val plan = WidgetSizePolicy.plan(WidgetSizePolicy.DEFAULT_WIDTH_DP, height)
            assertTrue(
                "yükseklik ${height}dp: dikey boşluk ${plan.rootVerticalPaddingDp}dp",
                plan.rootVerticalPaddingDp <= WidgetSizePolicy.MAX_ROOT_VERTICAL_PADDING_DP
            )
            assertTrue(
                "yükseklik ${height}dp: dikey boşluk yataydan büyük olmamalı",
                plan.rootVerticalPaddingDp <= plan.horizontalPaddingDp
            )
        }
    }

    @Test
    fun horizontalPaddingStaysConstantSoDesignDoesNotShift() {
        for (height in WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP..700 step 5) {
            val plan = WidgetSizePolicy.plan(WidgetSizePolicy.DEFAULT_WIDTH_DP, height)
            assertEquals(WidgetSizePolicy.PADDING_DP, plan.horizontalPaddingDp)
        }
    }

    @Test
    fun nextDoseCardNeverGrowsIntoDeadSpace() {
        // "Sıradaki İlaç" alanı gereksiz yüksekliğe çıkmamalı: dikey iç boşluk sınırlı.
        for (height in WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP..700 step 5) {
            val plan = WidgetSizePolicy.plan(WidgetSizePolicy.DEFAULT_WIDTH_DP, height)
            assertTrue(
                "yükseklik ${height}dp: sıradaki kart boşluğu ${plan.nextCardPaddingDp}dp",
                plan.nextCardPaddingDp <= WidgetSizePolicy.MAX_NEXT_CARD_PADDING_DP
            )
        }
    }

    @Test
    fun contentFitsAsSoonAsItsBandStarts() {
        // Bant başladığı anda içerik sığmalı; aksi hâlde kırpılma olur.
        assertTrue(
            "kısa bant içeriği en küçük boyuta sığmalı",
            WidgetSizePolicy.requiredHeightDp(WidgetSizePolicy.HeightBand.SHORT) <=
                WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP
        )
        assertTrue(
            "normal bant içeriği kendi eşiğine sığmalı",
            WidgetSizePolicy.requiredHeightDp(WidgetSizePolicy.HeightBand.NORMAL) <=
                WidgetSizePolicy.SHORT_MAX_HEIGHT_DP
        )
        assertTrue(
            "uzun bant içeriği kendi eşiğine sığmalı",
            WidgetSizePolicy.requiredHeightDp(WidgetSizePolicy.HeightBand.TALL) <=
                WidgetSizePolicy.TALL_MIN_HEIGHT_DP
        )
    }

    @Test
    fun defaultSizeIsAtLeastAsLargeAsTheContentItShows() {
        val plan = WidgetSizePolicy.plan(
            WidgetSizePolicy.DEFAULT_WIDTH_DP,
            WidgetSizePolicy.DEFAULT_HEIGHT_DP
        )
        assertEquals(WidgetSizePolicy.HeightBand.NORMAL, plan.band)
        assertTrue(
            WidgetSizePolicy.requiredHeightDp(plan.band) <= WidgetSizePolicy.DEFAULT_HEIGHT_DP
        )
        assertTrue(
            "varsayılan genişlikte kartlar okunabilir",
            WidgetSizePolicy.cardWidthDp(WidgetSizePolicy.DEFAULT_WIDTH_DP) >=
                WidgetSizePolicy.MIN_CARD_WIDTH_DP
        )
    }

    // --- Launcher'dan gelen boyut bilgisi ---

    @Test
    fun unknownSizeFallsBackToSafeDefaults() {
        assertEquals(WidgetSizePolicy.DEFAULT_WIDTH_DP, WidgetSizePolicy.widthFrom(0, 0))
        assertEquals(WidgetSizePolicy.DEFAULT_HEIGHT_DP, WidgetSizePolicy.heightFrom(0, 0))
        val plan = WidgetSizePolicy.plan(0, 0)
        assertTrue("varsayılan planda ad ve saat var", plan.nameSp > 0f && plan.timeSp > 0f)
        assertEquals(WidgetSizePolicy.HeightBand.NORMAL, plan.band)
    }

    @Test
    fun possibleSizesNeverOverrideTheCurrentSize() {
        // Issue #124 (regresyon): OPTION_APPWIDGET_SIZES "olası" boyutlardır ve çoğu launcher'da
        // sabittir (varsayılan boyut). Birincil kaynak MIN/MAX'tır; liste mevcut boyutun önüne
        // geçerse dikey boyutlandırmada plan donar (çerçeve değişir, içerik değişmez).
        val picked = WidgetSizePolicy.sizeFromOptions(
            minWidthDp = 203,
            minHeightDp = 260,
            maxWidthDp = 350,
            maxHeightDp = 400,
            candidates = listOf(190 to 180, 276 to 220)
        )
        assertEquals(203 to 260, picked)
        assertEquals(
            "260dp yükseklik uzun banda geçmeli (içerik büyümeli)",
            WidgetSizePolicy.HeightBand.TALL,
            WidgetSizePolicy.plan(picked.first, picked.second).band
        )
    }

    @Test
    fun sizeReadsMinBoundFirstSoContentNeverOverflows() {
        // MIN_* = widget örneğinin ŞU ANKİ boyutunun alt sınırı → taşma olmaması için birincil.
        assertEquals(
            190 to 250,
            WidgetSizePolicy.sizeFromOptions(
                minWidthDp = 190,
                minHeightDp = 250,
                maxWidthDp = 320,
                maxHeightDp = 400,
                candidates = listOf(320 to 400)
            )
        )
    }

    @Test
    fun sizeFallsBackToMaxWhenMinIsMissing() {
        assertEquals(
            300 to 320,
            WidgetSizePolicy.sizeFromOptions(
                minWidthDp = 0,
                minHeightDp = 0,
                maxWidthDp = 300,
                maxHeightDp = 320
            )
        )
    }

    @Test
    fun sizeFallsBackToPossibleSizesOnlyWhenBoundsAreMissing() {
        // MIN ve MAX hiç gelmezse (eski/özel host): en küçük olası boyut, o da yoksa varsayılan.
        assertEquals(
            200 to 240,
            WidgetSizePolicy.sizeFromOptions(0, 0, 0, 0, listOf(203 to 280, 200 to 240))
        )
        assertEquals(
            WidgetSizePolicy.DEFAULT_WIDTH_DP to WidgetSizePolicy.DEFAULT_HEIGHT_DP,
            WidgetSizePolicy.sizeFromOptions(0, 0, 0, 0)
        )
    }

    @Test
    fun sizeNeverGoesBelowPolicyFloor() {
        // Launcher abartılı küçük boyut bildirse bile politika tabanının altına inilmez.
        assertEquals(
            WidgetSizePolicy.MIN_RESIZE_WIDTH_DP to WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP,
            WidgetSizePolicy.sizeFromOptions(50, 40, 0, 0, listOf(50 to 40))
        )
        // Geçersiz (0 veya negatif) adaylar yok sayılır.
        assertEquals(
            WidgetSizePolicy.DEFAULT_WIDTH_DP to WidgetSizePolicy.DEFAULT_HEIGHT_DP,
            WidgetSizePolicy.sizeFromOptions(0, 0, 0, 0, listOf(0 to 0, -5 to 100))
        )
    }

    @Test
    fun verticalGrowthMovesThroughEveryBand() {
        // Dikey sürükleme: MIN_HEIGHT arttıkça bant ve içerik gerçekten değişmeli.
        val shortPlan = WidgetSizePolicy.plan(0, WidgetSizePolicy.sizeFromOptions(203, 150, 203, 150).second)
        val normalPlan = WidgetSizePolicy.plan(0, WidgetSizePolicy.sizeFromOptions(203, 180, 203, 180).second)
        val tallPlan = WidgetSizePolicy.plan(0, WidgetSizePolicy.sizeFromOptions(203, 320, 203, 320).second)
        assertEquals(WidgetSizePolicy.HeightBand.SHORT, shortPlan.band)
        assertEquals(WidgetSizePolicy.HeightBand.NORMAL, normalPlan.band)
        assertEquals(WidgetSizePolicy.HeightBand.TALL, tallPlan.band)
        // Küçültmede ad gizlenmez; yalnızca saat küçülür (kesin 3 × 2, kırpılma yok).
        assertTrue("küçültmede ilaç adı görünür kalır", shortPlan.nameSp > 0f)
        assertTrue("küçültmede saat küçülür", shortPlan.timeSp < normalPlan.timeSp)
        assertTrue("büyütmede saat büyür", tallPlan.timeSp > normalPlan.timeSp)
        assertTrue("büyütmede sayılar büyür", tallPlan.numberSp > normalPlan.numberSp)
        assertTrue("büyütmede dikey boşluk artar", tallPlan.rootVerticalPaddingDp >= normalPlan.rootVerticalPaddingDp)
        // Daraltma ve büyütme sırasında içerik her zaman sığmalı.
        for (height in 150..400 step 5) {
            val plan = WidgetSizePolicy.plan(203, height)
            assertTrue(
                "yükseklik ${height}dp: gereken ${WidgetSizePolicy.requiredHeightDp(plan.band)}dp",
                WidgetSizePolicy.requiredHeightDp(plan.band) <= height
            )
        }
    }

    @Test
    fun lowerBoundIsPreferredSoContentNeverOverflows() {
        // OPTION_APPWIDGET_MIN_* alt sınırdır: taşma olmaması için önce o kullanılır.
        assertEquals(
            WidgetSizePolicy.MIN_RESIZE_WIDTH_DP,
            WidgetSizePolicy.widthFrom(WidgetSizePolicy.MIN_RESIZE_WIDTH_DP, 300)
        )
        assertEquals(210, WidgetSizePolicy.heightFrom(210, 320))
        // Alt sınır bildirilmezse üst sınır, o da yoksa güvenli varsayılan.
        assertEquals(300, WidgetSizePolicy.widthFrom(0, 300))
        assertEquals(320, WidgetSizePolicy.heightFrom(0, 320))
    }

    /** Kayan nokta karşılaştırması (JUnit'in delta'lı assertEquals'ine bağımlı olmadan). */
    private fun assertNear(expected: Float, actual: Float, delta: Float) {
        assertTrue(
            "beklenen ${expected} ± ${delta}, gerçek ${actual}",
            kotlin.math.abs(expected - actual) <= delta
        )
    }
}
