package com.ozzkkk.ilactakip.widget

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.pm.ApplicationInfo
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.util.SizeF
import android.view.View
import android.widget.FrameLayout
import android.widget.RemoteViews
import com.ozzkkk.ilactakip.R
import org.json.JSONObject
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Widget teşhis kaydı — Samsung One UI'da gerçek boyut/yerleşim ölçümü için **salt gözlem**.
 *
 * ## Neyi DEĞİŞTİRMEZ
 * - Gönderilen `RemoteViews` içeriğine, boyut planına, yazı boyutlarına, görünürlüklere ve tıklama
 *   davranışına dokunmaz: yalnızca okur, ölçer ve dosyaya yazar.
 * - Hata durumunda sessizce durur (`runCatching`): widget güncellemesi asla bu yüzden bozulmaz.
 * - **Yalnızca hata ayıklanabilir (debug) derlemede** çalışır; `ApplicationInfo.FLAG_DEBUGGABLE`
 *   kapalıysa hiçbir şey yapmaz (release davranışı birebir aynı kalır).
 * - Gizlilik: ilaç adı, doz, sayılar veya başka kullanıcı verisi **kaydedilmez**; yalnızca
 *   boyut/ölçü/bant bilgileri ve cihaz bilgisi yazılır.
 *
 * ## Neyi KAYDEDER
 * - `AppWidgetManager` seçenekleri: `OPTION_APPWIDGET_MIN/MAX_WIDTH/HEIGHT`, `OPTION_APPWIDGET_SIZES`
 *   (launcher'ın bildirdiği boyutlar — `dumpsys appwidget` ile aynı kaynak).
 * - Politikamızın bu seçeneklerden çıkardığı boyut ve uygulanan plan (bant, punto, boşluklar).
 * - **Ölçülen** çerçeve: aynı `RemoteViews` bir konak görünümde gerçekten ölçülür; kök, "Sıradaki
 *   İlaç" kartı ve kart satırının piksel yükseklikleri dp'ye çevrilir. Böylece "içerik çerçeveye
 *   sığıyor mu, ne kadar boşluk kalıyor" sorusu cihazdan gelen boyutla yanıtlanır.
 * - Ortam: model, üretici, Android/One UI sürümleri, yoğunluk, ekran dp, yazı ölçeği, yön.
 *
 * ## Çıktı
 * `getExternalFilesDir()/widget-diagnostics/entries.jsonl` (ham kayıt) ve `report.md` (okunabilir
 * tablo). Dosyalar `adb pull` ile alınır; ayrıntılı protokol `docs/widget-diagnostics.md`.
 *
 * Not: hücre yüksekliği Android API'sinde yoktur; raporun "satır tahmini" sütunu
 * [WidgetDiagnosticsFormat.ASSUMED_CELL_HEIGHTS_DP] **varsayımına** dayanır ve öyle etiketlenir.
 */
internal object WidgetDiagnostics {

    /** Logcat etiketi: `adb logcat -s WidgetDiag`. */
    const val TAG = "WidgetDiag"

    /** Teşhis klasörü adı — köprü ([WidgetDiagnosticsPlugin]) de aynı klasörü kullanır. */
    const val DIR_NAME = "widget-diagnostics"
    private const val ENTRIES_FILE = "entries.jsonl"
    private const val REPORT_FILE = "report.md"

    /** Dosya şişmesin: en fazla bu kadar kayıt tutulur (en yeniler kalır). */
    private const val MAX_ENTRIES = 120

    private val timeFormat = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US)

    @Volatile
    private var cachedEnvironment: Map<String, Any?>? = null

    /** Teşhis yalnızca hata ayıklanabilir derlemede çalışır. */
    fun isEnabled(context: Context): Boolean = runCatching {
        (context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0
    }.getOrDefault(false)

    /**
     * Tek bir widget güncellemesini/seçenek değişimini kaydeder.
     *
     * [views]: gönderilen **tek** `RemoteViews` (boyut haritası değil) — ölçüm bunun üzerinde yapılır.
     * [options]: `onAppWidgetOptionsChanged` ile gelen taze paket veya `getAppWidgetOptions()`.
     * Hiçbir istisna dışarı sızmaz.
     */
    fun record(
        context: Context,
        appWidgetId: Int,
        trigger: String,
        options: Bundle,
        currentSizeDp: Pair<Int, Int>,
        plan: WidgetSizePolicy.Plan,
        views: RemoteViews?,
        hasData: Boolean
    ) {
        if (!isEnabled(context)) return
        runCatching {
            val env = environment(context)
            val measured = views?.let { measure(context, it, currentSizeDp, plan, hasData) }
            val entry = buildEntry(
                appWidgetId = appWidgetId,
                trigger = trigger,
                options = options,
                currentSizeDp = currentSizeDp,
                plan = plan,
                measured = measured,
                hasData = hasData,
                environment = env
            )
            val dir = storageDir(context)
            appendEntry(dir, entry)
            writeReport(dir, env)
            Log.i(TAG, summaryLine(entry))
        }.onFailure { error ->
            Log.w(TAG, "teşhis kaydı yazılamadı: ${error.javaClass.simpleName}")
        }
    }

    // --- Ölçüm --------------------------------------------------------------------------------

    private data class Measured(
        val frameWidthDp: Float,
        val frameHeightDp: Float,
        val contentHeightDp: Float,
        val nextCardDp: Float,
        val cardsRowDp: Float,
        val cardBoxDp: Float,
        val note: String
    )

    /**
     * Aynı `RemoteViews`'i bir konak görünümde gerçekten ölçer. Launcher'ın vereceği boyut
     * (seçeneklerden gelen dp) piksele çevrilip EXACTLY ölçü olarak uygulanır; böylece "içerik bu
     * çerçevede ne kadar yer kaplıyor" sorusu tahminle değil, gerçek `measure/layout` ile yanıtlanır.
     */
    private fun measure(
        context: Context,
        views: RemoteViews,
        sizeDp: Pair<Int, Int>,
        plan: WidgetSizePolicy.Plan,
        hasData: Boolean
    ): Measured? = runCatching {
        val density = context.resources.displayMetrics.density
        val widthPx = max(1, (max(sizeDp.first, 1) * density).roundToInt())
        val heightPx = max(1, (max(sizeDp.second, 1) * density).roundToInt())
        val host = FrameLayout(context)
        val root = views.apply(context, host)
        root.measure(
            View.MeasureSpec.makeMeasureSpec(widthPx, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(heightPx, View.MeasureSpec.EXACTLY)
        )
        root.layout(0, 0, widthPx, heightPx)

        // Açık `View?` türü: `findViewById` platform türü döndürür, `null` kontrolleri anlamlı olsun.
        val nextCard: View? = root.findViewById<View>(R.id.widgetNextCard)
        val cards: View? = root.findViewById<View>(R.id.widgetCards)
        val count: View? = root.findViewById<View>(R.id.widgetTakenCount)
        val label: View? = root.findViewById<View>(R.id.widgetTakenLabel)

        val rootPadPx = plan.rootVerticalPaddingDp * density
        val rowGapPx = WidgetSizePolicy.ROW_GAP_DP * density
        val cardPadPx = WidgetSizePolicy.CARD_VERTICAL_PADDING_DP * density

        // Açık `Float` türü şart: `Int`/`Float` dalları karışınca Kotlin ortak türü çözemiyor.
        val cardBoxPx: Float = when {
            count != null && label != null && count.height + label.height > 0 ->
                count.height.toFloat() + label.height.toFloat() + 2 * cardPadPx
            cards != null -> cards.height.toFloat()
            else -> 0f
        }
        val nextCardPx: Float =
            if (nextCard != null && nextCard.visibility == View.VISIBLE) nextCard.height.toFloat() else 0f
        val contentPx = if (!hasData) {
            // Boş durum: yalnızca mesaj görünür; içerik çerçeveyi doldurur.
            root.height.toFloat()
        } else {
            2 * rootPadPx + nextCardPx + (if (nextCardPx > 0f) rowGapPx else 0f) + cardBoxPx
        }
        Measured(
            frameWidthDp = widthPx / density,
            frameHeightDp = heightPx / density,
            contentHeightDp = contentPx / density,
            nextCardDp = nextCardPx / density,
            cardsRowDp = (cards?.height?.toFloat() ?: 0f) / density,
            cardBoxDp = cardBoxPx / density,
            note = if (hasData) "veri var" else "boş durum"
        )
    }.onFailure { error ->
        Log.w(TAG, "ölçüm yapılamadı: ${error.javaClass.simpleName}")
    }.getOrNull()

    // --- Kayıt ---------------------------------------------------------------------------------

    private fun buildEntry(
        appWidgetId: Int,
        trigger: String,
        options: Bundle,
        currentSizeDp: Pair<Int, Int>,
        plan: WidgetSizePolicy.Plan,
        measured: Measured?,
        hasData: Boolean,
        environment: Map<String, Any?>
    ): Map<String, Any?> {
        val sizes = optionSizes(options)
        val entry = linkedMapOf<String, Any?>(
            "zaman" to timeFormat.format(Date()),
            "tetikleyici" to trigger,
            "appWidgetId" to appWidgetId,
            "durum" to if (hasData) "veri" else "boş",
            "minW" to options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0),
            "minH" to options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0),
            "maxW" to options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 0),
            "maxH" to options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0),
            "secilenW" to currentSizeDp.first,
            "secilenH" to currentSizeDp.second,
            "boyutSayisi" to sizes.size,
            "boyutlar" to sizes.map { "${it.first}x${it.second}" },
            "bant" to plan.band.name,
            "saatSp" to plan.timeSp,
            "adSp" to plan.nameSp,
            "etiketSp" to plan.nextLabelSp,
            "sayiSp" to plan.numberSp,
            "kartEtiketSp" to plan.labelSp,
            "kartGenislikDp" to plan.cardWidthDp,
            "kokDikeyDp" to plan.rootVerticalPaddingDp,
            "sarkiDikeyDp" to plan.nextCardPaddingDp,
            "gerekenIcerikDp" to WidgetSizePolicy.requiredHeightDp(plan.band),
            "olculenIcerikDp" to (measured?.contentHeightDp ?: -1f),
            "olculenCerceveW" to (measured?.frameWidthDp ?: -1f),
            "olculenCerceveH" to (measured?.frameHeightDp ?: -1f),
            "sarkiKartDp" to (measured?.nextCardDp ?: -1f),
            "kartSatiriDp" to (measured?.cardsRowDp ?: -1f),
            "kartKutusuDp" to (measured?.cardBoxDp ?: -1f),
            "olcumNotu" to (measured?.note ?: "ölçüm alınamadı")
        )
        val content = measured?.contentHeightDp ?: -1f
        entry["sigiyor"] = if (content > 0f) WidgetDiagnosticsFormat.fits(currentSizeDp.second, content) else null
        entry["payDp"] = if (content > 0f) WidgetDiagnosticsFormat.extraSpaceDp(currentSizeDp.second, content) else null
        entry["satirTahmini"] = WidgetDiagnosticsFormat.rowEstimateLine(currentSizeDp.second)
        entry.putAll(environment)
        return entry
    }

    private fun optionSizes(options: Bundle): List<Pair<Int, Int>> {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return emptyList()
        @Suppress("DEPRECATION")
        val sizes = options.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)
            ?: return emptyList()
        return sizes.mapNotNull { size ->
            val width = size.width.toInt()
            val height = size.height.toInt()
            if (width > 0 && height > 0) width to height else null
        }
    }

    // --- Ortam ---------------------------------------------------------------------------------

    private fun environment(context: Context): Map<String, Any?> = cachedEnvironment ?: runCatching {
        val configuration = context.resources.configuration
        val metrics = context.resources.displayMetrics
        val versionName = runCatching {
            context.packageManager.getPackageInfo(context.packageName, 0).versionName
        }.getOrNull().orEmpty()
        linkedMapOf<String, Any?>(
            "cihaz" to "${Build.MANUFACTURER} ${Build.MODEL}".trim(),
            "android" to Build.VERSION.RELEASE,
            "sdk" to Build.VERSION.SDK_INT,
            "oneUi" to systemProp("ro.build.version.oneui").ifEmpty { systemProp("ro.build.version.sem") },
            "yogunlukDpi" to metrics.densityDpi,
            "yogunluk" to metrics.density,
            "ekranDp" to "${configuration.screenWidthDp}x${configuration.screenHeightDp}",
            "yon" to if (configuration.orientation == Configuration.ORIENTATION_LANDSCAPE) "yatay" else "dikey",
            "fontScale" to configuration.fontScale,
            "uygulama" to "ilactakip $versionName"
        ).also { cachedEnvironment = it }
    }.getOrElse { emptyMap() }

    private fun systemProp(name: String): String = runCatching {
        val process = ProcessBuilder("getprop", name).redirectErrorStream(true).start()
        process.inputStream.bufferedReader().use { it.readText() }.trim()
    }.getOrDefault("")

    // --- Dosya çıktısı -------------------------------------------------------------------------

    private fun storageDir(context: Context): File {
        val base = context.getExternalFilesDir(null) ?: context.filesDir
        return File(base, DIR_NAME).apply { mkdirs() }
    }

    private fun appendEntry(dir: File, entry: Map<String, Any?>) {
        val file = File(dir, ENTRIES_FILE)
        val line = WidgetDiagnosticsFormat.jsonLine(entry)
        val existing = runCatching { file.readLines() }.getOrDefault(emptyList())
        val kept = (existing + line).takeLast(MAX_ENTRIES)
        file.writeText(kept.joinToString("\n", postfix = "\n"))
    }

    private fun writeReport(dir: File, environment: Map<String, Any?>) {
        val entries = runCatching { File(dir, ENTRIES_FILE).readLines() }
            .getOrDefault(emptyList())
            .mapNotNull { line ->
                runCatching { JSONObject(line) }.getOrNull()
            }
        val report = buildString {
            appendLine("# İlaç Takip widget teşhis raporu")
            appendLine()
            appendLine("> Bu rapor **cihazda otomatik** toplandı. Sayılar gerçek ölçümlerdir; ancak")
            appendLine("> “satır tahmini” sütunu **varsayılan** hücre yüksekliklerine dayanır (ölçüm değil).")
            appendLine("> Toplama: ${timeFormat.format(Date())} · Yalnızca hata ayıklanabilir derleme.")
            appendLine()
            appendLine("## Cihaz / ortam")
            appendLine()
            val envRows = environment.entries.map { (key, value) ->
                listOf(key, value?.toString() ?: WidgetDiagnosticsFormat.NO_VALUE)
            }
            append(WidgetDiagnosticsFormat.markdownTable(listOf("Alan", "Değer"), envRows))
            appendLine()
            appendLine("## Widget boyut politikası (sabit, `WidgetSizePolicy`)")
            appendLine()
            append(
                WidgetDiagnosticsFormat.markdownTable(
                    listOf("Alan", "Değer"),
                    listOf(
                        listOf("minWidth (XML)", "${WidgetSizePolicy.DEFAULT_WIDTH_DP}dp"),
                        listOf("minHeight (XML)", "${WidgetSizePolicy.DEFAULT_HEIGHT_DP}dp"),
                        listOf("minResizeWidth (XML)", "${WidgetSizePolicy.MIN_RESIZE_WIDTH_DP}dp"),
                        listOf("minResizeHeight (XML)", "${WidgetSizePolicy.MIN_RESIZE_HEIGHT_DP}dp"),
                        listOf("targetCellWidth × Height", "${WidgetSizePolicy.TARGET_COLUMNS} × ${WidgetSizePolicy.TARGET_ROWS}"),
                        listOf(
                            "gereken içerik (×${WidgetSizePolicy.MAX_FONT_SCALE} ölçek)",
                            "${WidgetSizePolicy.requiredHeightDp(WidgetSizePolicy.HeightBand.SHORT)} / " +
                                "${WidgetSizePolicy.requiredHeightDp(WidgetSizePolicy.HeightBand.NORMAL)} / " +
                                "${WidgetSizePolicy.requiredHeightDp(WidgetSizePolicy.HeightBand.TALL)}dp"
                        )
                    )
                )
            )
            appendLine()
            appendLine("## Ölçümler (her güncelleme / yeniden boyutlandırma)")
            appendLine()
            val header = listOf(
                "zaman", "tetik", "id", "bildirilen alt sınır", "bildirilen üst sınır",
                "politika boyutu", "bant", "ölçülen çerçeve", "ölçülen içerik", "sığıyor", "pay",
                "satır tahmini (VARSAYIM)"
            )
            val rows = entries.map { json ->
                listOf(
                    json.optString("zaman"),
                    json.optString("tetikleyici"),
                    json.optString("appWidgetId"),
                    "${json.optInt("minW")}×${json.optInt("minH")}",
                    "${json.optInt("maxW")}×${json.optInt("maxH")}",
                    "${json.optInt("secilenW")}×${json.optInt("secilenH")}",
                    json.optString("bant"),
                    "${WidgetDiagnosticsFormat.dpText(json.optDouble("olculenCerceveW").toFloat())}×" +
                        WidgetDiagnosticsFormat.dpText(json.optDouble("olculenCerceveH").toFloat()),
                    WidgetDiagnosticsFormat.dpText(json.optDouble("olculenIcerikDp").toFloat()),
                    if (json.isNull("sigiyor")) WidgetDiagnosticsFormat.NO_VALUE
                    else WidgetDiagnosticsFormat.verdictLabel(json.optBoolean("sigiyor")),
                    WidgetDiagnosticsFormat.dpText(json.optDouble("payDp").toFloat()),
                    json.optString("satirTahmini")
                )
            }
            append(WidgetDiagnosticsFormat.markdownTable(header, rows))
            appendLine()
            appendLine("## Ham veri")
            appendLine()
            appendLine("- `entries.jsonl`: her satır bir JSON kaydı (aynı bilgiler + punto/boşluk ayrıntıları).")
            appendLine("- Dosyalar: `getExternalFilesDir()/$DIR_NAME/`")
            appendLine("- Toplama: `adb pull /sdcard/Android/data/com.ozzkkk.ilactakip/files/$DIR_NAME/`")
            appendLine()
            appendLine("## Yorum kuralları (ölçüm → karar)")
            appendLine()
            appendLine("| Ölçüm | Yorum |")
            appendLine("| --- | --- |")
            appendLine("| Ölçülen çerçeve ≈ 2 × hücre adımı ve daha aşağı inmiyor | `minResizeHeight` gerçekten 2 satırda tutuyor |")
            appendLine("| Ölçülen çerçeve ≈ 1 × hücre adımı | 1 satıra inilebiliyor; alt sınır yükseltilmeli (veya dikey küçültme kapatılmalı) |")
            appendLine("| Başlangıç ≈ 3 × hücre adımı | `minHeight` fazla; 2 satır penceresine çekilmeli |")
            appendLine("| `sığıyor = TAŞMA` | içerik çerçeveye sığmıyor; punto/boşluk veya alt sınır gözden geçirilmeli |")
        }
        File(dir, REPORT_FILE).writeText(report)
    }

    private fun summaryLine(entry: Map<String, Any?>): String = buildString {
        append("id=").append(entry["appWidgetId"])
        append(" tetik=").append(entry["tetikleyici"])
        append(" launcher=").append(entry["minW"]).append("x").append(entry["minH"])
            .append("..").append(entry["maxW"]).append("x").append(entry["maxH"])
        append(" politika=").append(entry["secilenW"]).append("x").append(entry["secilenH"])
        append(" bant=").append(entry["bant"])
        append(" icerik=").append(entry["olculenIcerikDp"]).append("dp")
        append(" sigiyor=").append(entry["sigiyor"])
        append(" pay=").append(entry["payDp"]).append("dp")
        append(" varsayim_satir=").append(entry["satirTahmini"])
    }
}
