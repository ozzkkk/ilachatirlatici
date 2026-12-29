package com.ozzkkk.ilactakip.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Teşhis dosyası kurallarının JVM testleri (Issue #121).
 *
 * Bu testler **Android gerektirmez** ve cihaz davranışı hakkında hiçbir şey kanıtlamaz:
 * yalnız beyaz liste, ön izleme sınırı, `dumpsys` filtresi, boyut biçimi ve paylaşım metni
 * kurallarını doğrular. Widget boyutları/politikası burada ölçülmez.
 */
class WidgetDiagnosticsFilesTest {

    @Test
    fun yalnizUcDosyaAdiIzinli() {
        assertTrue(WidgetDiagnosticsFiles.isAllowed("report.md"))
        assertTrue(WidgetDiagnosticsFiles.isAllowed("entries.jsonl"))
        assertTrue(WidgetDiagnosticsFiles.isAllowed("dumpsys.txt"))
        assertEquals(
            listOf(false, false, false, false, false),
            listOf(
                WidgetDiagnosticsFiles.isAllowed("secret.txt"),
                WidgetDiagnosticsFiles.isAllowed("../widget-diagnostics/report.md"),
                WidgetDiagnosticsFiles.isAllowed("/sdcard/report.md"),
                WidgetDiagnosticsFiles.isAllowed(""),
                WidgetDiagnosticsFiles.isAllowed(null)
            )
        )
    }

    @Test
    fun mimeTuruDosyayaGore() {
        assertEquals("text/markdown", WidgetDiagnosticsFiles.mimeType("report.md"))
        assertEquals("application/json", WidgetDiagnosticsFiles.mimeType("entries.jsonl"))
        assertEquals("text/plain", WidgetDiagnosticsFiles.mimeType("dumpsys.txt"))
        assertEquals("text/plain", WidgetDiagnosticsFiles.mimeType("bilinmeyen"))
    }

    @Test
    fun onizlemeSatirSiniri() {
        val metin = (1..500).joinToString("\n") { "satır $it" }
        val onizleme = WidgetDiagnosticsFiles.preview(metin, 300)
        assertEquals(300, onizleme.shownLines)
        assertEquals(500, onizleme.totalLines)
        assertTrue(onizleme.truncated)
        assertEquals("satır 1", onizleme.text.lines().first())
        assertEquals("satır 300", onizleme.text.lines().last())
    }

    @Test
    fun kisaMetinKirpilmaz() {
        val onizleme = WidgetDiagnosticsFiles.preview("tek\niki", 300)
        assertEquals(2, onizleme.shownLines)
        assertFalse(onizleme.truncated)
        assertEquals("tek\niki", onizleme.text)
    }

    @Test
    fun onizlemeSiniriEnAzBirSatir() {
        val onizleme = WidgetDiagnosticsFiles.preview("a\nb\nc", 0)
        assertEquals(1, onizleme.shownLines)
        assertEquals("a", onizleme.text)
    }

    @Test
    fun dumpsysYalnizBizimPaketiTutar() {
        val satirlar = (0 until 12).map { index ->
            if (index == 5) "AppWidget(id=1) provider=com.ozzkkk.ilactakip/.widget.MedicineWidgetProvider" else "başka satır $index"
        }
        val sonuc = WidgetDiagnosticsFiles.filterDumpsys(satirlar.joinToString("\n"), contextLines = 2)
        assertEquals(12, sonuc.totalLines)
        assertEquals(5, sonuc.keptLines) // 3..7 aralığı (paket ± 2)
        assertTrue(sonuc.filtered)
        assertFalse(sonuc.empty)
        assertTrue(sonuc.text.contains("com.ozzkkk.ilactakip"))
        assertFalse(sonuc.text.contains("başka satır 0"))
    }

    @Test
    fun dumpsysPaketYoksaBos() {
        val sonuc = WidgetDiagnosticsFiles.filterDumpsys("yalnız başka uygulamalar\nikinci satır")
        assertTrue(sonuc.empty)
        assertEquals(0, sonuc.keptLines)
        assertEquals("", sonuc.text)
    }

    @Test
    fun dumpsysBosMetinGuvenli() {
        val sonuc = WidgetDiagnosticsFiles.filterDumpsys("   ")
        assertTrue(sonuc.empty)
        assertEquals(0, sonuc.totalLines)
    }

    @Test
    fun dumpsysUstSinirUygulanir() {
        val uzun = (0 until 400).joinToString("\n") { "com.ozzkkk.ilactakip " + "x".repeat(1200) }
        val sonuc = WidgetDiagnosticsFiles.filterDumpsys(uzun)
        assertTrue(sonuc.text.length <= WidgetDiagnosticsFiles.DUMPSYS_MAX_CHARS)
        assertTrue(sonuc.text.contains("kısaltıldı"))
    }

    @Test
    fun boyutBicimi() {
        assertEquals("512 B", WidgetDiagnosticsFiles.humanSize(512))
        assertEquals("2.0 KB", WidgetDiagnosticsFiles.humanSize(2048))
        assertEquals("5.0 MB", WidgetDiagnosticsFiles.humanSize(5L * 1024 * 1024))
    }

    @Test
    fun paylasimMetniBaslikVeBolumleriTasir() {
        val metin = WidgetDiagnosticsFiles.shareText(
            "İlaç Takip — teşhis",
            listOf("report.md" to "satır 1", "dumpsys.txt" to "AppWidget id=1")
        )
        assertTrue(metin.startsWith("İlaç Takip — teşhis"))
        assertTrue(metin.contains("--- report.md ---"))
        assertTrue(metin.contains("--- dumpsys.txt ---"))
        assertTrue(metin.contains("AppWidget id=1"))
    }

    @Test
    fun paylasimMetniSinirlanir() {
        val uzun = "y".repeat(WidgetDiagnosticsFiles.MAX_SHARE_CHARS * 2)
        val metin = WidgetDiagnosticsFiles.shareText("başlık", listOf("entries.jsonl" to uzun))
        assertTrue(metin.length <= WidgetDiagnosticsFiles.MAX_SHARE_CHARS)
        assertTrue(metin.contains("kısaltıldı"))
    }

    @Test
    fun capSinirindaKirpmaBildirir() {
        val kisa = WidgetDiagnosticsFiles.cap("abc", 10)
        assertFalse(kisa.truncated)
        assertEquals("abc", kisa.text)

        val uzun = WidgetDiagnosticsFiles.cap("a".repeat(50), 20)
        assertTrue(uzun.truncated)
        assertTrue(uzun.text.length <= 20)
    }
}
