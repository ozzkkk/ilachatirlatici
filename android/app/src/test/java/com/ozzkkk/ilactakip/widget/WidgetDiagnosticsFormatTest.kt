package com.ozzkkk.ilactakip.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Teşhis raporu biçimlendirmesinin JVM testleri (Issue: Samsung One UI ölçümü).
 *
 * Bu testler `WidgetDiagnosticsFormat`'ın **saf** davranışını doğrular: metin kaçışı, tablo üretimi,
 * "sığıyor/pay" hesabı ve JSON satırı. Cihaz davranışı, launcher veya hücre yüksekliği hakkında
 * hiçbir şey kanıtlamazlar — hücre değerleri varsayımdır.
 */
class WidgetDiagnosticsFormatTest {

    @Test
    fun fitsAllowsHalfDpRoundingOnly() {
        assertTrue(WidgetDiagnosticsFormat.fits(hostHeightDp = 150, contentHeightDp = 123.4f))
        assertTrue("tam eşit sığmalı", WidgetDiagnosticsFormat.fits(hostHeightDp = 123, contentHeightDp = 123f))
        assertTrue(
            "0,5dp yuvarlama payı",
            WidgetDiagnosticsFormat.fits(hostHeightDp = 150, contentHeightDp = 150.4f)
        )
        assertEquals(
            "1dp taşma sığmamalı",
            false,
            WidgetDiagnosticsFormat.fits(hostHeightDp = 149, contentHeightDp = 150f)
        )
        assertEquals(
            "bilinmeyen çerçeve sığmış sayılmaz",
            false,
            WidgetDiagnosticsFormat.fits(hostHeightDp = 0, contentHeightDp = 100f)
        )
    }

    @Test
    fun extraSpaceNeverGoesNegative() {
        assertEquals(27f, WidgetDiagnosticsFormat.extraSpaceDp(150, 123f))
        assertEquals(0f, WidgetDiagnosticsFormat.extraSpaceDp(100, 123f))
        assertEquals(0f, WidgetDiagnosticsFormat.extraSpaceDp(0, 123f))
    }

    @Test
    fun rowEstimateRoundsUpAndRejectsInvalidInput() {
        assertEquals(2, WidgetDiagnosticsFormat.rowEstimate(150, 130))
        assertEquals("tam bir hücre 1 satır", 1, WidgetDiagnosticsFormat.rowEstimate(130, 130))
        assertEquals("bir hücre + 1dp 2 satır", 2, WidgetDiagnosticsFormat.rowEstimate(131, 130))
        assertEquals(1, WidgetDiagnosticsFormat.rowEstimate(150, 160))
        assertEquals(3, WidgetDiagnosticsFormat.rowEstimate(220, 105))
        assertEquals(0, WidgetDiagnosticsFormat.rowEstimate(0, 130))
        assertEquals(0, WidgetDiagnosticsFormat.rowEstimate(150, 0))
    }

    @Test
    fun rowEstimateLineListsEveryAssumedCellHeight() {
        val line = WidgetDiagnosticsFormat.rowEstimateLine(220)
        assertEquals(
            "varsayım listesi kadar ok işareti",
            WidgetDiagnosticsFormat.ASSUMED_CELL_HEIGHTS_DP.size,
            line.split("→").size - 1
        )
        assertTrue("ilk varsayım görünmeli: $line", line.startsWith("105→3"))
        assertTrue("satır varsayım olduğunu gizlemez", line.contains("160→2"))
    }

    @Test
    fun escapeCellFlattensMarkdownBreakingCharacters() {
        assertEquals("a\\|b c", WidgetDiagnosticsFormat.escapeCell("a|b\nc"))
        assertEquals(WidgetDiagnosticsFormat.NO_VALUE, WidgetDiagnosticsFormat.escapeCell("   "))
        assertEquals(WidgetDiagnosticsFormat.NO_VALUE, WidgetDiagnosticsFormat.escapeCell(null))
    }

    @Test
    fun markdownTablePadsMissingCellsAndTrimsExtras() {
        val table = WidgetDiagnosticsFormat.markdownTable(
            header = listOf("a", "b"),
            rows = listOf(listOf("1"), listOf("1", "2", "3"))
        )
        val lines = table.trim().split("\n")
        assertEquals("başlık + ayırıcı + 2 satır", 4, lines.size)
        assertTrue("başlık satırı: ${lines[0]}", lines[0] == "| a | b |")
        assertTrue("ayırıcı satır: ${lines[1]}", lines[1] == "| --- | --- |")
        assertTrue("eksik hücre doldurulmalı: ${lines[2]}", lines[2].endsWith("| " + WidgetDiagnosticsFormat.NO_VALUE + " |"))
        assertTrue("fazla sütun atılmalı: ${lines[3]}", lines[3] == "| 1 | 2 |")
    }

    @Test
    fun jsonLineIsStableAndEscaped() {
        val line = WidgetDiagnosticsFormat.jsonLine(
            linkedMapOf(
                "b" to 1,
                "a" to "tırnak \" ve \\ ters bölü",
                "c" to null
            )
        )
        assertEquals(
            "{\"a\":\"tırnak \\\" ve \\\\ ters bölü\",\"b\":1,\"c\":null}",
            line
        )
    }

    @Test
    fun jsonValueHandlesNestedStructures() {
        assertEquals("[\"190x220\",\"203x260\"]", WidgetDiagnosticsFormat.jsonValue(listOf("190x220", "203x260")))
        assertEquals("{\"payDp\":27.0,\"sigiyor\":true}", WidgetDiagnosticsFormat.jsonValue(mapOf("sigiyor" to true, "payDp" to 27.0f)))
        assertEquals("null", WidgetDiagnosticsFormat.jsonValue(Float.NaN))
    }

    @Test
    fun dpTextAlwaysUsesDotSeparator() {
        assertEquals("27.5", WidgetDiagnosticsFormat.dpText(27.5f))
        assertEquals("0.0", WidgetDiagnosticsFormat.dpText(0f))
        assertEquals("-1.0", WidgetDiagnosticsFormat.dpText(-1f))
    }
}
