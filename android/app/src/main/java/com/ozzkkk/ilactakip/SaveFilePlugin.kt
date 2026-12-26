package com.ozzkkk.ilactakip

import android.Manifest
import android.content.ContentValues
import android.content.Intent
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.core.content.FileProvider
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.File

/**
 * Web katmanının ürettiği yedek ve rapor dosyalarını cihaza yazan köprü (Tur 30).
 *
 * Neden gerekli: Capacitor WebView'ında indirme dinleyicisi yoktur; tarayıcıda çalışan
 * `a[download]` + blob yolu APK içinde sessizce hiçbir şey yapmıyordu. Bu köprü iki iş yapar:
 *
 *  - save  : dosyayı **İndirilenler/İlaç Takip/** klasörüne yazar. Android 10+ (API 29)
 *            MediaStore kullanır, izin gerekmez. Android 9 ve altında genel İndirilenler
 *            klasörüne yazar ve WRITE_EXTERNAL_STORAGE izni ister (manifest: maxSdkVersion 28).
 *  - share : dosyayı önbelleğe yazıp Android paylaşım menüsünü açar (WhatsApp, Drive, e-posta).
 *            FileProvider (authority: <applicationId>.fileprovider) kullanır, izin gerekmez.
 *
 * Dosya adı ve MIME türü JS'ten gelir; içerik base64 olarak taşınır.
 */
@CapacitorPlugin(
    name = "SaveFile",
    permissions = [Permission(alias = "storage", strings = [Manifest.permission.WRITE_EXTERNAL_STORAGE])]
)
class SaveFilePlugin : Plugin() {

    private val folder = "İlaç Takip"

    @PluginMethod
    fun save(call: PluginCall) {
        // Android 10+ için izin gerekmez; MediaStore doğrudan İndirilenler'e yazar.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q &&
            getPermissionState("storage") != PermissionState.GRANTED
        ) {
            requestPermissionForAlias("storage", call, "storagePermissionCallback")
            return
        }
        writeToDownloads(call)
    }

    @PermissionCallback
    private fun storagePermissionCallback(call: PluginCall) {
        if (getPermissionState("storage") != PermissionState.GRANTED) {
            call.reject("Depolama izni verilmedi. Dosyayı paylaşarak da kaydedebilirsiniz.")
            return
        }
        writeToDownloads(call)
    }

    private fun writeToDownloads(call: PluginCall) {
        val fileName = safeFileName(call.getString("fileName"))
        val mimeType = call.getString("mimeType") ?: "application/octet-stream"
        val bytes = decodeBytes(call)
        if (bytes == null) {
            call.reject("Dosya içeriği boş.")
            return
        }
        try {
            val relative = Environment.DIRECTORY_DOWNLOADS + "/" + folder
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, fileName)
                    put(MediaStore.Downloads.MIME_TYPE, mimeType)
                    put(MediaStore.Downloads.RELATIVE_PATH, relative)
                    put(MediaStore.Downloads.IS_PENDING, 1)
                }
                val resolver = context.contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: throw IllegalStateException("İndirilenler klasörü açılamadı.")
                resolver.openOutputStream(uri)?.use { it.write(bytes) }
                    ?: throw IllegalStateException("Dosya yazılamadı.")
                values.clear()
                values.put(MediaStore.Downloads.IS_PENDING, 0)
                resolver.update(uri, values, null, null)
                resolveSaved(call, uri.toString(), relative + "/" + fileName, fileName)
                return
            }
            // Android 9 ve altı: genel İndirilenler klasörü (izin yukarıda istendi).
            val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), folder)
            if (!dir.exists() && !dir.mkdirs()) throw IllegalStateException("Klasör oluşturulamadı.")
            val file = uniqueFile(dir, fileName)
            file.writeBytes(bytes)
            val uri = FileProvider.getUriForFile(context, context.packageName + ".fileprovider", file)
            resolveSaved(call, uri.toString(), relative + "/" + file.name, file.name)
        } catch (error: Exception) {
            call.reject("Dosya kaydedilemedi: " + (error.message ?: "bilinmeyen hata"))
        }
    }

    private fun resolveSaved(call: PluginCall, uri: String, path: String, fileName: String) {
        call.resolve(JSObject().apply {
            put("uri", uri)
            put("path", "İndirilenler/" + folder + "/" + fileName)
            put("filePath", path)
            put("fileName", fileName)
        })
    }

    @PluginMethod
    fun share(call: PluginCall) {
        val fileName = safeFileName(call.getString("fileName"))
        val mimeType = call.getString("mimeType") ?: "application/octet-stream"
        val bytes = decodeBytes(call)
        if (bytes == null) {
            call.reject("Dosya içeriği boş.")
            return
        }
        try {
            val dir = File(context.cacheDir, "share")
            if (!dir.exists() && !dir.mkdirs()) throw IllegalStateException("Önbellek klasörü oluşturulamadı.")
            val file = File(dir, fileName)
            file.writeBytes(bytes)
            val uri = FileProvider.getUriForFile(context, context.packageName + ".fileprovider", file)
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = mimeType
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, fileName)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val chooser = Intent.createChooser(intent, "Yedeği paylaş")
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            val host = activity ?: context
            if (host !is android.app.Activity) chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            host.startActivity(chooser)
            call.resolve(JSObject().apply {
                put("shared", true)
                put("fileName", fileName)
            })
        } catch (error: Exception) {
            call.reject("Paylaşım açılamadı: " + (error.message ?: "bilinmeyen hata"))
        }
    }

    /** base64 içeriği baytlara çevirir; boş/geçersiz içerikte null döner. */
    private fun decodeBytes(call: PluginCall): ByteArray? {
        val base64 = call.getString("base64") ?: return null
        if (base64.isEmpty()) return null
        return try {
            android.util.Base64.decode(base64, android.util.Base64.DEFAULT)
        } catch (error: IllegalArgumentException) {
            null
        }
    }

    /** Dosya adından yol ayırıcıları ve denetim karakterleri temizlenir. */
    private fun safeFileName(raw: String?): String {
        val cleaned = (raw ?: "").replace("/", "-").replace("\\", "-")
            .filter { it.code >= 32 }
            .trim()
        return cleaned.ifEmpty { "ilac-takip-yedek.json" }.take(120)
    }

    /** Aynı adlı dosya varsa "ad (2).uzantı" üretir (üzerine yazmaz). */
    private fun uniqueFile(dir: File, fileName: String): File {
        val dot = fileName.lastIndexOf('.')
        val base = if (dot > 0) fileName.substring(0, dot) else fileName
        val extension = if (dot > 0) fileName.substring(dot) else ""
        var candidate = File(dir, fileName)
        var index = 2
        while (candidate.exists()) {
            candidate = File(dir, "$base ($index)$extension")
            index += 1
        }
        return candidate
    }
}
