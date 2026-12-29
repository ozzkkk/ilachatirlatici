package com.ozzkkk.ilactakip.widget

import java.util.Locale
import kotlin.math.ceil
import kotlin.math.max

/**
 * Widget teşhis raporunun **saf** biçimlendirme katmanı (Issue: Samsung One UI ölçümü).
 *
 * Android/JSON bağımlılığı yoktur: JVM birim testleriyle doğrulanır. Buradaki fonksiyonlar
 * yalnızca metin üretir — widget'ın görünümünü, verisini veya boyut politikasını **değiştirmez**.
 *
 * Ölçüm ile varsayım ayrımı:
 * - [rowEstimate] yalnızca `ceil(yükseklik / hücre)` hesabıdır; hücre değeri cihazdan **ölçülmüş**
 *   değil, [ASSUMED_CELL_HEIGHTS_DP] listesindeki **varsayımdır**. Raporda bu sütun “varsayım”
 *   olarak etiketlenir.
 * - [fits] ve [extraSpaceDp] cihazdan gelen çerçeve yüksekliği ile bizim düzenimizin ölçülen
 *   içerik yüksekliğini karşılaştırır; ikisi de gerçek sayıdır (uydurma değer yok).
 */
object WidgetDiagnosticsFormat {

    /**
     * Hücre yüksekliği **varsayımları** (dp). Raporda “satır tahmini” sütunu bunlara dayanır ve
     * açıkça “varsayım” olarak işaretlenir; cihaz ölçümü değildir. One UI 5–6 satırlı ızgaralar
     * için tipik aralık, 4 satırlı tablet ızgarası için üst uç dahil edilmiştir.
     */
    val ASSUMED_CELL_HEIGHTS_DP = listOf(105, 115, 130, 140, 160, 175)

    /** Değer yoksa tabloda görünen işaret. */
    const val NO_VALUE = "—"

    /** İçerik çerçeveye sığıyor mu? (0,5dp yuvarlama payı) */
    fun fits(hostHeightDp: Int, contentHeightDp: Float): Boolean =
        hostHeightDp > 0 && contentHeightDp > 0f && contentHeightDp <= hostHeightDp + 0.5f

    /** Çerçeve yüksekliği içerikten ne kadar fazla? (negatif olmaz) */
    fun extraSpaceDp(hostHeightDp: Int, contentHeightDp: Float): Float =
        if (hostHeightDp <= 0 || contentHeightDp <= 0f) 0f
        else max(0f, hostHeightDp - contentHeightDp)

    /** `ceil(yükseklik / hücre)` — geçersiz girdide 0 (uydurma satır üretmez). */
    fun rowEstimate(hostHeightDp: Int, cellDp: Int): Int =
        if (hostHeightDp <= 0 || cellDp <= 0) 0
        else ceil(hostHeightDp.toDouble() / cellDp).toInt()

    /** “varsayım: 105→2, 115→2, …” biçiminde tek satır özet. */
    fun rowEstimateLine(hostHeightDp: Int): String =
        ASSUMED_CELL_HEIGHTS_DP.joinToString(", ") { cell ->
            "$cell→" + rowEstimate(hostHeightDp, cell).toString()
        }

    /** Sığıyor/sığmıyor etiketi (Türkçe, rapor okunabilirliği için). */
    fun verdictLabel(fits: Boolean): String = if (fits) "sığıyor" else "TAŞMA"

    /** Ondalık dp metni: her zaman nokta ayırıcı (rapor deterministik kalsın). */
    fun dpText(value: Float): String = String.format(Locale.US, "%.1f", value)

    /** Markdown tablo hücresi: boru/yeni satır kaçışı, kırpma. */
    fun escapeCell(text: String?): String {
        val cleaned = (text ?: return NO_VALUE)
            .replace("\r", " ")
            .replace("\n", " ")
            .replace("|", "\\|")
            .trim()
        return if (cleaned.isEmpty()) NO_VALUE else cleaned
    }

    /**
     * Markdown tablosu üretir. Satırlar eksik sütun taşıyorsa [NO_VALUE] ile tamamlanır; fazlası
     * kırpılır. Böylece rapor dosyası her zaman geçerli bir tablodur.
     */
    fun markdownTable(header: List<String>, rows: List<List<String>>): String {
        require(header.isNotEmpty()) { "header boş olamaz" }
        val columns = header.size
        val builder = StringBuilder()
        builder.append("| ")
            .append(header.joinToString(" | ") { escapeCell(it) })
            .append(" |\n")
        builder.append("|")
            .append(" --- |".repeat(columns))
            .append("\n")
        for (row in rows) {
            val normalized = (0 until columns).map { index -> escapeCell(row.getOrNull(index)) }
            builder.append("| ").append(normalized.joinToString(" | ")).append(" |\n")
        }
        return builder.toString()
    }

    /**
     * Tek satırlık JSON (JSONL) üretimi. Anahtarlar sıralanır → çıktı kararlıdır ve testlerde
     * birebir karşılaştırılabilir. Android `org.json` bağımlılığı yoktur.
     */
    fun jsonLine(values: Map<String, Any?>): String = jsonValue(values)

    fun jsonValue(value: Any?): String = when (value) {
        null -> "null"
        is String -> "\"" + escapeJson(value) + "\""
        is Boolean -> value.toString()
        is Int, is Long, is Short, is Byte -> value.toString()
        is Float -> if (value.isFinite()) value.toString() else "null"
        is Double -> if (value.isFinite()) value.toString() else "null"
        is Map<*, *> -> value.entries
            .sortedBy { it.key?.toString() ?: "" }
            .joinToString(",", "{", "}") { entry ->
                jsonValue(entry.key?.toString() ?: "null") + ":" + jsonValue(entry.value)
            }
        is Iterable<*> -> value.joinToString(",", "[", "]") { jsonValue(it) }
        is Array<*> -> value.joinToString(",", "[", "]") { jsonValue(it) }
        else -> jsonValue(value.toString())
    }

    /** JSON metin kaçışı: tırnak, ters bölü ve kontrol karakterleri. */
    fun escapeJson(text: String): String {
        val builder = StringBuilder(text.length + 8)
        for (char in text) {
            when (char) {
                '"' -> builder.append("\\\"")
                '\\' -> builder.append("\\\\")
                '\n' -> builder.append("\\n")
                '\r' -> builder.append("\\r")
                '\t' -> builder.append("\\t")
                else -> if (char < ' ') {
                    builder.append(String.format(Locale.US, "\\u%04x", char.code))
                } else {
                    builder.append(char)
                }
            }
        }
        return builder.toString()
    }
}
