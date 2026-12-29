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
        assertEquals(178, WidgetSizePolicy.MIN_RESIZE_WIDTH_DP)
        assertEquals(needed, WidgetSizePolicy.MIN_RESIZE_WIDTH_DP)
        assertTrue(
            "alt sınırda kart tam olarak ${WidgetSizePolicy.MIN_CARD_WIDTH_DP}dp olmalı",
            WidgetSizePolicy.cardWidthDp(WidgetSizePolicy.MIN_RESIZE_WIDTH_DP) ==
                WidgetSizePolicy.MIN_CARD_WIDTH_DP.toFloat()
        )
    }

    @Test
    fun readabilityFloorCoversLongestLabelAtTenSp() {
        // En uzun etiket "ALINMADI": 8 karakter × ~0.6 × 10sp ≈ 48dp; karta 2 × 1dp iç boşluk
        // ve pay eklendiğinde 52dp taban yeterli olmalı.
        val labelWidthDp = 8 * 0.6 * 10
        val available = WidgetSizePolicy.MIN_CARD_WIDTH_DP -
            2 * WidgetSizePolicy.CARD_INNER_PADDING_DP
        assertTrue(
            "kart içi genişlik ${available}dp, etiket ${labelWidthDp}dp",
            available >= labelWidthDp
        )
    }

    // --- Gerçek varsayılan boyut: 3 × 2 hücre (Issue #123) ---

    @Test
    fun targetCellSizeIsThreeByTwo() {
        assertEquals(3, WidgetSizePolicy.TARGET_COLUMNS)
        assertEquals(2, WidgetSizePolicy.TARGET_ROWS)
        assertEquals(WidgetSizePolicy.TARGET_COLUMNS, WidgetSizePolicy.CARD_COLUMNS)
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
        // One UI satır yüksekliği ~120-150dp; 180dp 2 satıra denk gelmeli.
        for (cell in 120..150) {
            assertEquals(
                "hücre yüksekliği ${cell}dp: varsayılan yükseklik 2 satır olmalı",
                WidgetSizePolicy.TARGET_ROWS,
                WidgetSizePolicy.cellsFor(WidgetSizePolicy.DEFAULT_HEIGHT_DP, cell)
            )
        }
    }

    @Test
    fun threeByTwoSizeHoldsAllContentWithoutClipping() {
        // 3 × 2 hücrenin One UI'daki yaklaşık karşılığı (~190 × ~260dp) içeriği kesmeden taşımalı.
        val width = 190
        val height = 260
        assertEquals(WidgetSizePolicy.TARGET_COLUMNS, WidgetSizePolicy.cellsFor(width, 65))
        assertEquals(WidgetSizePolicy.TARGET_ROWS, WidgetSizePolicy.cellsFor(height, 130))
        val plan = WidgetSizePolicy.plan(width, height)
        assertTrue(plan.showTitle && plan.showName)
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
            "varsayılan genişlikte en uzun etiket (48dp) için yer: ${available}dp",
            available >= 8 * 0.6 * 10
        )
    }

    @Test
    fun resizeFloorStaysBelowDefaultSize() {
        // minResize* > min* olursa Android o alanı yok sayar (küçültme yine imkânsız olur).
        // Varsayılan boyut: 180 × 180dp (medicine_widget_info.xml) → One UI'da 3 × 2 hücre.
        assertEquals(180, WidgetSizePolicy.DEFAULT_WIDTH_DP)
        assertEquals(180, WidgetSizePolicy.DEFAULT_HEIGHT_DP)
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
        assertEquals(10f, short.labelSp)
        assertEquals(22f, short.numberSp)
    }

    @Test
    fun shortBandHidesMedicineNameAndShrinksNextDoseOnly() {
        val short = WidgetSizePolicy.plan(180, 150)
        val normal = WidgetSizePolicy.plan(180, 180)
        assertEquals(WidgetSizePolicy.HeightBand.SHORT, short.band)
        assertEquals(WidgetSizePolicy.HeightBand.NORMAL, normal.band)
        assertFalse("kısa boyutta ilaç adı gizlenir", short.showName)
        assertTrue("kısa boyutta başlık kalır", short.showTitle)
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
        val tall = WidgetSizePolicy.plan(180, 320)
        val normal = WidgetSizePolicy.plan(180, 180)
        assertEquals(WidgetSizePolicy.HeightBand.TALL, tall.band)
        assertTrue("uzun bantta saat büyür", tall.timeSp > normal.timeSp)
        assertTrue("uzun bantta sayılar büyür", tall.numberSp > normal.numberSp)
        assertTrue("uzun bantta etiket büyür", tall.labelSp > normal.labelSp)
        assertTrue(tall.showName && tall.showTitle)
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
        assertTrue(plan.showName && plan.showTitle)
        assertEquals(WidgetSizePolicy.HeightBand.NORMAL, plan.band)
    }

    @Test
    fun lowerBoundIsPreferredSoContentNeverOverflows() {
        // OPTION_APPWIDGET_MIN_* alt sınırdır: taşma olmaması için önce o kullanılır.
        assertEquals(178, WidgetSizePolicy.widthFrom(178, 300))
        assertEquals(210, WidgetSizePolicy.heightFrom(210, 320))
        // Alt sınır bildirilmezse üst sınır, o da yoksa güvenli varsayılan.
        assertEquals(300, WidgetSizePolicy.widthFrom(0, 300))
        assertEquals(320, WidgetSizePolicy.heightFrom(0, 320))
    }
}
