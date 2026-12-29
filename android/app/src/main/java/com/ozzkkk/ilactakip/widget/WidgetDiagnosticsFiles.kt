package com.ozzkkk.ilactakip.widget

import java.util.Locale

/**
 * Widget teşhis dosyalarının **okuma kuralları** — saf Kotlin (Android bağımlılığı yok).
 *
 * Neden ayrı dosya: bu kurallar (beyaz liste, ön izleme sınırı, `dumpsys` filtresi, paylaşım
 * metni) Android olmadan test edilebilsin. Widget davranışına, boyut politikasına ve ilaç
 * verisine dokunmaz; yalnız `widget-diagnostics/` klasöründeki üç dosyayla ilgilenir.
 *
 * Gizlilik: dosya adları **beyaz listedir** (yol geçişi/Dizin kaçışı reddedilir) ve bu üç dosya
 * zaten ilaç adı, doz veya kullanıcı verisi içermez (bkz. [WidgetDiagnostics]).
 */
internal object WidgetDiagnosticsFiles {

    const val REPORT = "report.md"
    const val ENTRIES = "entries.jsonl"
    const val DUMPSYS = "dumpsys.txt"

    /** Okunmasına/paylaşılmasına izin verilen dosyalar — tek doğruluk kaynağı. */
    val NAMES = listOf(REPORT, ENTRIES, DUMPSYS)

    /** Tek okumada en fazla bu kadar karakter taşınır (WebView'a sınırlı veri gider). */
    const val MAX_READ_CHARS = 512 * 1024

    /** Paylaşım metni üst sınırı: WhatsApp/ChatGPT gibi uygulamalar uzun metni kesebiliyor. */
    const val MAX_SHARE_CHARS = 60_000

    /** Ekranda gösterilen satır sayısı; kalanı için "kısaltıldı" notu çıkar. */
    const val PREVIEW_LINES = 300

    /** İçe aktarılan `dumpsys` metni için üst sınır (yalnız bizim paket blokları tutulur). */
    const val DUMPSYS_MAX_CHARS = 200 * 1024

    /** Paket adının çevresinde tutulan satır sayısı (komuttaki `grep -A 25` ile aynı mantık). */
    const val DUMPSYS_CONTEXT_LINES = 25

    /** İzin verilen dosya adı mı? Yalnız üç ad; `../` gibi adlar reddedilir. */
    fun isAllowed(name: String?): Boolean = name != null && NAMES.contains(name)

    /** Dosya adına göre MIME türü (paylaşım/önizleme için). */
    fun mimeType(name: String?): String = when (name) {
        REPORT -> "text/markdown"
        ENTRIES -> "application/json"
        DUMPSYS -> "text/plain"
        else -> "text/plain"
    }

    /** Ön izleme: ilk [maxLines] satır + toplam satır sayısı. */
    data class Preview(val text: String, val shownLines: Int, val totalLines: Int) {
        val truncated: Boolean get() = shownLines < totalLines
    }

    fun preview(text: String?, maxLines: Int = PREVIEW_LINES): Preview {
        val lines = (text ?: "").split("\n")
        val limit = if (maxLines < 1) 1 else maxLines
        val shown = if (lines.size > limit) lines.subList(0, limit) else lines
        return Preview(shown.joinToString("\n"), shown.size, lines.size)
    }

    /**
     * `dumpsys appwidget` çıktısından yalnız bizim paketimizin geçtiği satırları (ve çevresindeki
     * [contextLines] satırı) tutar. Uygulama `dumpsys`'i kendisi çalıştıramaz (sistem izni
     * `android.permission.DUMP` gerekir); kullanıcı dosyayı içe aktarır, burada süzülür.
     */
    data class DumpsysResult(val text: String, val keptLines: Int, val totalLines: Int) {
        val filtered: Boolean get() = keptLines < totalLines
        val empty: Boolean get() = keptLines == 0
    }

    fun filterDumpsys(
        text: String?,
        packageName: String = "com.ozzkkk.ilactakip",
        contextLines: Int = DUMPSYS_CONTEXT_LINES
    ): DumpsysResult {
        val lines = (text ?: "").split("\n")
        if (lines.isEmpty() || (lines.size == 1 && lines[0].isBlank())) {
            return DumpsysResult("", 0, 0)
        }
        val context = if (contextLines < 0) 0 else contextLines
        val keep = BooleanArray(lines.size)
        lines.forEachIndexed { index, line ->
            if (line.contains(packageName)) {
                val from = (index - context).coerceAtLeast(0)
                val to = (index + context).coerceAtMost(lines.size - 1)
                for (position in from..to) keep[position] = true
            }
        }
        val kept = lines.filterIndexed { index, _ -> keep[index] }
        val joined = cap(kept.joinToString("\n"), DUMPSYS_MAX_CHARS)
        return DumpsysResult(joined.text, kept.size, lines.size)
    }

    /** 1024 tabanlı kısa boyut metni (1.2 KB / 3.4 MB). */
    fun humanSize(bytes: Long): String = when {
        bytes >= 1024L * 1024L -> String.format(Locale.US, "%.1f MB", bytes / 1048576.0)
        bytes >= 1024L -> String.format(Locale.US, "%.1f KB", bytes / 1024.0)
        else -> "$bytes B"
    }

    /** Kısaltma sonucu: metin + kısaltıldı mı. */
    data class Capped(val text: String, val truncated: Boolean)

    fun cap(text: String?, limit: Int = MAX_SHARE_CHARS): Capped {
        val value = text ?: ""
        val max = if (limit < 1) 1 else limit
        if (value.length <= max) return Capped(value, false)
        val note = "\n… (kısaltıldı: toplam ${value.length} karakter)"
        // Not sığmıyorsa (çok küçük sınır) yalnız sert kesme yapılır; sınır her durumda korunur.
        if (max <= note.length) return Capped(value.substring(0, max), true)
        val room = max - note.length
        return Capped(value.substring(0, room) + note, true)
    }

    /**
     * Paylaşım metni: başlık + dosya başlıkları ve gövdeleri. Toplam uzunluk
     * [MAX_SHARE_CHARS] ile sınırlanır (WhatsApp/ChatGPT sınırlarına takılmasın).
     */
    fun shareText(title: String, sections: List<Pair<String, String>>, limit: Int = MAX_SHARE_CHARS): String {
        val builder = StringBuilder()
        builder.append(title.trim()).append('\n')
        sections.forEach { (name, body) ->
            builder.append('\n').append("--- ").append(name).append(" ---\n")
            builder.append(body.trimEnd()).append('\n')
        }
        return cap(builder.toString(), limit).text
    }
}
