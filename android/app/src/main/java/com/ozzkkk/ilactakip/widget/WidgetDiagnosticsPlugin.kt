package com.ozzkkk.ilactakip.widget

import android.content.Intent
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File

/**
 * Widget teşhis raporu köprüsü (Issue #121) — **yalnız hata ayıklanabilir derlemede** çalışır.
 *
 * Neden gerekli: teşhis dosyaları `Android/data/com.ozzkkk.ilactakip/files/widget-diagnostics/`
 * altında. Android 11+ bu klasörü üçüncü parti dosya yöneticilerine **kapattığı** için kullanıcı
 * rapora erişemiyordu. Bu köprü dosyaları uygulama içinde gösterir ve metin olarak paylaştırır.
 *
 * Sınırlar:
 * - `status`  : bölümün görünürlüğü (debug mu?) ve üç dosyanın varlık/boyut/tarih bilgisi.
 * - `read`    : **yalnız** beyaz listedeki üç ad ([WidgetDiagnosticsFiles.NAMES]).
 * - `importDumpsys`: kullanıcının seçtiği `dumpsys.txt` metnini süzer (bizim paket ±25 satır)
 *   ve teşhis klasörüne yazar. Uygulama `dumpsys`'i **kendisi çalıştırmaz**; bu sistem izni
 *   (`android.permission.DUMP`) gerektirir.
 * - `shareText`: Android paylaşım menesi (WhatsApp, e-posta, ChatGPT) — metin olarak.
 *
 * Widget davranışına, boyut politikasına ve ilaç verisine dokunmaz; ilaç verisi okumaz.
 */
@CapacitorPlugin(name = "WidgetDiagnostics")
class WidgetDiagnosticsPlugin : Plugin() {

    /** Teşhis klasörü: teşhis kaydının yazdığı klasörün aynısı. */
    private fun diagnosticsDir(): File {
        val base = context.getExternalFilesDir(null) ?: context.filesDir
        return File(base, WidgetDiagnostics.DIR_NAME)
    }

    @PluginMethod
    fun status(call: PluginCall) {
        val enabled = WidgetDiagnostics.isEnabled(context)
        val dir = diagnosticsDir()
        val files = JSArray()
        WidgetDiagnosticsFiles.NAMES.forEach { name ->
            val file = File(dir, name)
            val exists = file.isFile
            files.put(JSObject().apply {
                put("name", name)
                put("exists", exists)
                put("size", if (exists) file.length() else 0L)
                put("modified", if (exists) file.lastModified() else 0L)
            })
        }
        call.resolve(JSObject().apply {
            put("enabled", enabled)
            put("dir", dir.absolutePath)
            put("files", files)
        })
    }

    @PluginMethod
    fun read(call: PluginCall) {
        if (!requireEnabled(call)) return
        val name = call.getString("name")
        if (!WidgetDiagnosticsFiles.isAllowed(name)) {
            call.reject("Bilinmeyen dosya: yalnız report.md, entries.jsonl ve dumpsys.txt okunabilir.")
            return
        }
        val file = File(diagnosticsDir(), name!!)
        if (!file.isFile) {
            call.reject("Dosya yok: $name")
            return
        }
        try {
            val full = runCatching { file.readText() }.getOrElse { error ->
                call.reject("Dosya okunamadı: " + (error.message ?: "bilinmeyen hata"))
                return
            }
            val capped = WidgetDiagnosticsFiles.cap(full, WidgetDiagnosticsFiles.MAX_READ_CHARS)
            call.resolve(JSObject().apply {
                put("name", name)
                put("text", capped.text)
                put("truncated", capped.truncated)
                put("size", file.length())
                put("modified", file.lastModified())
                put("mimeType", WidgetDiagnosticsFiles.mimeType(name))
            })
        } catch (error: Exception) {
            call.reject("Dosya okunamadı: " + (error.message ?: "bilinmeyen hata"))
        }
    }

    @PluginMethod
    fun importDumpsys(call: PluginCall) {
        if (!requireEnabled(call)) return
        val text = call.getString("text")
        if (text.isNullOrBlank()) {
            call.reject("İçe aktarılacak metin boş.")
            return
        }
        val result = WidgetDiagnosticsFiles.filterDumpsys(text)
        if (result.empty) {
            call.reject(
                "Dosyada com.ozzkkk.ilactakip bulunamadı. " +
                    "Komut: adb shell dumpsys appwidget | grep -B2 -A 25 com.ozzkkk.ilactakip"
            )
            return
        }
        try {
            val dir = diagnosticsDir()
            if (!dir.exists() && !dir.mkdirs()) throw IllegalStateException("Klasör oluşturulamadı.")
            val file = File(dir, WidgetDiagnosticsFiles.DUMPSYS)
            file.writeText(result.text)
            call.resolve(JSObject().apply {
                put("saved", true)
                put("fileName", WidgetDiagnosticsFiles.DUMPSYS)
                put("keptLines", result.keptLines)
                put("totalLines", result.totalLines)
                put("filtered", result.filtered)
            })
        } catch (error: Exception) {
            call.reject("dumpsys.txt yazılamadı: " + (error.message ?: "bilinmeyen hata"))
        }
    }

    @PluginMethod
    fun shareText(call: PluginCall) {
        if (!requireEnabled(call)) return
        val text = call.getString("text")
        if (text.isNullOrBlank()) {
            call.reject("Paylaşılacak metin boş.")
            return
        }
        val subject = call.getString("subject") ?: "Widget teşhis raporu"
        try {
            val capped = WidgetDiagnosticsFiles.cap(text, WidgetDiagnosticsFiles.MAX_SHARE_CHARS)
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_SUBJECT, subject)
                putExtra(Intent.EXTRA_TEXT, capped.text)
            }
            val chooser = Intent.createChooser(intent, "Teşhis raporunu paylaş")
            val host = activity ?: context
            if (host !is android.app.Activity) chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            host.startActivity(chooser)
            call.resolve(JSObject().apply {
                put("shared", true)
                put("truncated", capped.truncated)
            })
        } catch (error: Exception) {
            call.reject("Paylaşım menüsü açılamadı: " + (error.message ?: "bilinmeyen hata"))
        }
    }

    /** Teşhis yalnız hata ayıklanabilir derlemede çalışır; değilse çağrı reddedilir. */
    private fun requireEnabled(call: PluginCall): Boolean {
        if (WidgetDiagnostics.isEnabled(context)) return true
        call.reject("Widget teşhis raporu yalnız test (debug) derlemesinde kullanılabilir.")
        return false
    }
}
