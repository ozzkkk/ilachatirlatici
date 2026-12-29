package com.ozzkkk.ilactakip.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Widget boyutlandırma kuralları (Issue #120).
 * Amaç: yatay/dikey boyutlandırma gerçekten çalışsın, içerik yeni alana uysun, hiçbir boyutta
 * metin kesilmesin/taşmasın ve üç kart (Alındı / Bekliyor / Alınmadı) okunabilir kalsın.
 */
class WidgetSizePolicyTest {

    // --- Genişlik: sütun sayısı ve kart okunabilirliği ---

    @Test
    fun narrowWidthSwitchesToTwoColumns() {
        // 3 hücrelik varsayılan genişlik (180dp): üç kart tek satırda 52dp'ye düşer → iki sütun.
        assertEquals(WidgetSizePolicy.COLUMNS_NARROW, WidgetSizePolicy.columnsFor(180))
        assertEquals(
            WidgetSizePolicy.Arrangement.GRID2,
            WidgetSizePolicy.arrangementFor(180)
        )
    }

    @Test
    fun wideWidthKeepsThreeCardsInOneRow() {
        // 240dp: (240 - 16 - 8) / 3 = 72dp ≥ 60dp okunabilirlik tabanı → tek satır.
        assertEquals(WidgetSizePolicy.COLUMNS_WIDE, WidgetSizePolicy.columnsFor(240))
        assertEquals(
            WidgetSizePolicy.Arrangement.ROW3,
            WidgetSizePolicy.arrangementFor(240)
        )
    }

    @Test
    fun cardWidthNeverDropsBelowReadabilityFloor() {
        // Kullanıcının ulaşabildiği tüm genişliklerde kart en az MIN_CARD_WIDTH_DP olmalı.
        for (width in WidgetSizePolicy.MIN_RESIZE_WIDTH_DP..600) {
            val columns = WidgetSizePolicy.columnsFor(width)
            val cardWidth = WidgetSizePolicy.cardWidthDp(width, columns)
            assertTrue(
                "genişlik ${width}dp, sütun $columns, kart ${cardWidth}dp",
                cardWidth >= WidgetSizePolicy.MIN_CARD_WIDTH_DP
            )
        }
    }

    @Test
    fun threeColumnsAreOnlyChosenWhenTheyRemainReadable() {
        for (width in 1..600) {
            val columns = WidgetSizePolicy.columnsFor(width)
            if (columns == WidgetSizePolicy.COLUMNS_WIDE) {
                assertTrue(
                    "genişlik ${width}dp üç sütuna izin vermemeli",
                    WidgetSizePolicy.cardWidthDp(width, columns) >= WidgetSizePolicy.MIN_CARD_WIDTH_DP
                )
            }
        }
    }

    @Test
    fun minimumResizeWidthFitsTwoCards() {
        // İki sütun + kenar boşlukları + ara boşluk alt sınırın içine sığmalı.
        val needed = 2 * WidgetSizePolicy.MIN_CARD_WIDTH_DP +
            2 * WidgetSizePolicy.PADDING_DP + WidgetSizePolicy.CARD_GAP_DP
        assertTrue(
            "minResizeWidth ${WidgetSizePolicy.MIN_RESIZE_WIDTH_DP}dp < gerekli ${needed}dp",
            WidgetSizePolicy.MIN_RESIZE_WIDTH_DP >= needed
        )
    }

    // --- Yükseklik: bantlar ---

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
    fun shortBandHidesTitleAndNameAndShrinksText() {
        val short = WidgetSizePolicy.plan(180, 150)
        assertEquals(WidgetSizePolicy.HeightBand.SHORT, short.band)
        assertFalse("kısa boyutta başlık gizlenir", short.showTitle)
        assertFalse("kısa boyutta ilaç adı gizlenir", short.showName)
        val normal = WidgetSizePolicy.plan(180, 210)
        assertTrue("kısa bant yazıları normalden küçük olmalı", short.numberSp < normal.numberSp)
        assertTrue("kısa bant saati normalden küçük olmalı", short.timeSp < normal.timeSp)
        assertTrue("kısa bant etiketi normalden küçük olmalı", short.labelSp < normal.labelSp)
        assertTrue("kısa bant kenar boşluğu daha dar olmalı", short.paddingDp < normal.paddingDp)
    }

    @Test
    fun tallBandEnlargesContentInsteadOfLeavingEmptySpace() {
        val tall = WidgetSizePolicy.plan(180, 320)
        val normal = WidgetSizePolicy.plan(180, 210)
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
        assertEquals(WidgetSizePolicy.Arrangement.GRID2, plan.arrangement)
        assertEquals(WidgetSizePolicy.HeightBand.SHORT, plan.band)
        assertTrue(
            "en küçük boyutta içerik sığmalı",
            WidgetSizePolicy.requiredHeightDp(plan.arrangement, plan.band) <=
                WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP
        )
    }

    @Test
    fun contentFitsAcrossReachableSizes() {
        // Ulaşılabilir her boyut için gereken yükseklik, elde olan yüksekliği aşmamalı.
        for (width in WidgetSizePolicy.MIN_RESIZE_WIDTH_DP..600 step 10) {
            for (height in WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP..700 step 10) {
                val plan = WidgetSizePolicy.plan(width, height)
                val needed = WidgetSizePolicy.requiredHeightDp(plan.arrangement, plan.band)
                assertTrue(
                    "genişlik ${width}dp yükseklik ${height}dp: gereken ${needed}dp",
                    needed <= height
                )
            }
        }
    }

    @Test
    fun defaultSizeIsAtLeastAsLargeAsTheContentItShows() {
        val plan = WidgetSizePolicy.plan(
            WidgetSizePolicy.DEFAULT_WIDTH_DP,
            WidgetSizePolicy.DEFAULT_HEIGHT_DP
        )
        assertEquals(WidgetSizePolicy.Arrangement.GRID2, plan.arrangement)
        assertEquals(WidgetSizePolicy.HeightBand.NORMAL, plan.band)
        assertTrue(
            WidgetSizePolicy.requiredHeightDp(plan.arrangement, plan.band) <=
                WidgetSizePolicy.DEFAULT_HEIGHT_DP
        )
    }

    // --- Launcher'dan gelen boyut bilgisi ---

    @Test
    fun unknownSizeFallsBackToSafeDefaults() {
        assertEquals(WidgetSizePolicy.DEFAULT_WIDTH_DP, WidgetSizePolicy.widthFrom(0, 0))
        assertEquals(WidgetSizePolicy.DEFAULT_HEIGHT_DP, WidgetSizePolicy.heightFrom(0, 0))
        val plan = WidgetSizePolicy.plan(0, 0)
        assertTrue(plan.showName && plan.showTitle)
        assertEquals(WidgetSizePolicy.Arrangement.GRID2, plan.arrangement)
    }

    @Test
    fun lowerBoundIsPreferredSoContentNeverOverflows() {
        // OPTION_APPWIDGET_MIN_* alt sınırdır: taşma olmaması için önce o kullanılır.
        assertEquals(180, WidgetSizePolicy.widthFrom(180, 300))
        assertEquals(210, WidgetSizePolicy.heightFrom(210, 320))
        // Alt sınır bildirilmezse üst sınır, o da yoksa güvenli varsayılan.
        assertEquals(300, WidgetSizePolicy.widthFrom(0, 300))
        assertEquals(320, WidgetSizePolicy.heightFrom(0, 320))
        assertEquals(WidgetSizePolicy.DEFAULT_WIDTH_DP, WidgetSizePolicy.widthFrom(0, 0))
        assertEquals(WidgetSizePolicy.DEFAULT_HEIGHT_DP, WidgetSizePolicy.heightFrom(0, 0))
    }

    @Test
    fun resizeFloorIsSmallerThanDefaultSize() {
        // minResize* > min* olursa Android o alanı yok sayar (küçültme yine imkânsız olur).
        // Varsayılan boyut: 180 × 210dp (medicine_widget_info.xml).
        assertEquals(150, WidgetSizePolicy.MIN_RESIZE_WIDTH_DP)
        assertEquals(150, WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP)
        assertTrue(WidgetSizePolicy.MIN_RESIZE_WIDTH_DP < WidgetSizePolicy.DEFAULT_WIDTH_DP)
        assertTrue(WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP < WidgetSizePolicy.DEFAULT_HEIGHT_DP)
    }
}
