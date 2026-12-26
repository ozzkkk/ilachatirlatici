package com.ozzkkk.ilactakip.alarm

import android.app.Activity
import android.app.NotificationManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Web katmanı ile tam ekran alarm arasındaki köprü.
 * schedule / cancel / cancelAll / consumeActions / canScheduleExact / reschedule.
 */
@CapacitorPlugin(name = "FullScreenAlarm")
class AlarmPlugin : Plugin() {

    override fun load() {
        AlarmService.createChannel(context)
    }

    @PluginMethod
    fun schedule(call: PluginCall) {
        val items: JSArray = call.getArray("alarms") ?: JSArray()
        var count = 0
        // exact=false ise Android "Alarmlar ve hatırlatıcılar" izni yok: alarm yaklaşık kuruldu.
        var exact = AlarmScheduler.canScheduleExact(context)
        try {
            for (index in 0 until items.length()) {
                val item = items.getJSONObject(index) ?: continue
                val id = item.optString("id")
                val at = item.optLong("at", 0L)
                if (id.isBlank() || at <= 0L) continue
                val exactNow = AlarmScheduler.schedule(
                    context,
                    id,
                    at,
                    item.optString("title", "İlaç zamanı"),
                    item.optString("body", ""),
                    item.optBoolean("sound", true),
                    item.optBoolean("vibrate", true),
                    item.optInt("snooze", 0),
                    item.optString("doneLabel", "Tamam")
                )
                if (!exactNow) exact = false
                count++
            }
            call.resolve(JSObject().put("count", count).put("exact", exact))
        } catch (error: Exception) {
            call.reject("Alarm planlanamadı: " + error.message, error)
        }
    }

    @PluginMethod
    fun cancel(call: PluginCall) {
        val id = call.getString("id") ?: ""
        if (id.isBlank()) {
            call.reject("Alarm kimliği gerekli.")
            return
        }
        AlarmScheduler.cancel(context, id)
        call.resolve()
    }

    @PluginMethod
    fun cancelAll(call: PluginCall) {
        AlarmScheduler.cancelAll(context)
        call.resolve()
    }

    @PluginMethod
    fun reschedule(call: PluginCall) {
        AlarmScheduler.rescheduleAll(context)
        call.resolve()
    }

    @PluginMethod
    fun canScheduleExact(call: PluginCall) {
        call.resolve(JSObject().put("exact", AlarmScheduler.canScheduleExact(context)))
    }

    /**
     * Alarmın uygulama kapalıyken çalması için gereken izinlerin durumu (Tur 31).
     * exact: tam zamanlı alarm · fullScreen: kilit ekranında pencere · battery: pil kısıtlaması yok.
     */
    @PluginMethod
    fun status(call: PluginCall) {
        val result = JSObject()
        result.put("exact", AlarmScheduler.canScheduleExact(context))
        result.put("sdk", Build.VERSION.SDK_INT)
        result.put("notifications", NotificationManagerCompat.from(context).areNotificationsEnabled())
        result.put(
            "battery",
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                (context.getSystemService(android.content.Context.POWER_SERVICE) as PowerManager)
                    .isIgnoringBatteryOptimizations(context.packageName)
            } else true
        )
        result.put(
            "fullScreen",
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                (context.getSystemService(android.content.Context.NOTIFICATION_SERVICE) as NotificationManager)
                    .canUseFullScreenIntent()
            } else true
        )
        call.resolve(result)
    }

    /** "Alarmlar ve hatırlatıcılar" izin ekranını açar (Android 12+). */
    @PluginMethod
    fun requestExact(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            openSettings(
                Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + context.packageName)),
                call
            )
        } else {
            call.resolve(JSObject().put("opened", false))
        }
    }

    /** Tam ekran bildirim izni (Android 14+ kilit ekranı penceresi için). */
    @PluginMethod
    fun requestFullScreen(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            openSettings(
                Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + context.packageName)),
                call
            )
        } else {
            openAppDetails(call)
        }
    }

    /** Pil optimizasyonundan muafiyet: önce doğrudan izin penceresi, olmazsa ayar listesi. */
    @PluginMethod
    fun requestBattery(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                val host = activity ?: context
                val direct = Intent(
                    Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:" + context.packageName)
                )
                if (host !is Activity) direct.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                host.startActivity(direct)
                call.resolve(JSObject().put("opened", true))
                return
            } catch (error: Exception) {
                // Bazı üreticiler doğrudan pencereyi kapatmış olabilir: listeye düş.
            }
        }
        openSettings(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS), call)
    }

    /** Bildirim izni kapalıysa uygulama bildirim ayarlarını açar. */
    @PluginMethod
    fun requestNotifications(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            openSettings(
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName),
                call
            )
        } else {
            openAppDetails(call)
        }
    }

    /** Deneme alarmı: 5 saniye sonra çalar. Uygulamayı kapatıp test etmek için. */
    @PluginMethod
    fun test(call: PluginCall) {
        val at = System.currentTimeMillis() + 5000L
        val id = "test|" + at
        val exact = AlarmScheduler.schedule(
            context, id, at,
            "Test alarmı", "Alarm çalışıyor. Uygulamayı kapatıp 5 saniye bekleyin.",
            true, true, 0, "Tamam"
        )
        val result = JSObject()
        result.put("at", at)
        result.put("exact", exact)
        call.resolve(result)
    }

    private fun openAppDetails(call: PluginCall) {
        openSettings(
            Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.packageName)),
            call
        )
    }

    /** Ayar ekranını açar; cihazda yoksa uygulama ayrıntılarına düşer. */
    private fun openSettings(intent: Intent, call: PluginCall) {
        val host = activity ?: context
        try {
            if (host !is Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            host.startActivity(intent)
            call.resolve(JSObject().put("opened", true))
        } catch (error: Exception) {
            try {
                val fallback = Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + context.packageName)
                )
                if (host !is Activity) fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                host.startActivity(fallback)
                call.resolve(JSObject().put("opened", true))
            } catch (inner: Exception) {
                call.reject("Ayarlar açılamadı: " + (inner.message ?: "bilinmeyen hata"))
            }
        }
    }

    /** Şu an çalan alarm var mı? Arayüz "Çalan alarm" kartını buna göre gösterir. */
    @PluginMethod
    fun ringing(call: PluginCall) {
        val current = AlarmRing.current(context)
        val result = JSObject()
        result.put("ringing", current != null)
        result.put("queue", AlarmRing.queueSize(context))
        if (current != null) {
            result.put("id", current.optString("id"))
            result.put("at", current.optLong("at", 0L))
            result.put("title", current.optString("title", ""))
            result.put("body", current.optString("body", ""))
            result.put("snooze", current.optInt("snooze", 0))
        }
        call.resolve(result)
    }

    /** Çalan alarmı kapatır (action: taken · skipped · missed). Sıradaki alarm varsa başlar. */
    @PluginMethod
    fun stop(call: PluginCall) {
        val action = call.getString("action") ?: "skipped"
        sendDecision(AlarmService.ACTION_DISMISS, action, 0)
        call.resolve(JSObject().put("ringing", AlarmRing.isRinging(context)))
    }

    /** Çalan alarmı 5/10/15 dakika erteler; erteleme alarmı cihazda kurulur. */
    @PluginMethod
    fun snooze(call: PluginCall) {
        val minutes = call.getInt("minutes") ?: 10
        sendDecision(AlarmService.ACTION_SNOOZE, null, minutes)
        call.resolve(JSObject().put("minutes", minutes))
    }

    /** Çalan alarmın penceresini öne getirir (pencere arkada kaldıysa). */
    @PluginMethod
    fun show(call: PluginCall) {
        val current = AlarmRing.current(context)
        if (current == null) {
            call.reject("Çalan alarm yok.")
            return
        }
        val intent = Intent(context, AlarmActivity::class.java).apply {
            putExtra("id", current.optString("id"))
            putExtra("at", current.optLong("at", 0L))
            putExtra("title", current.optString("title", "İlaç zamanı"))
            putExtra("body", current.optString("body", ""))
            putExtra("sound", current.optBoolean("sound", true))
            putExtra("vibrate", current.optBoolean("vibrate", true))
            putExtra("snooze", current.optInt("snooze", 0))
            putExtra("doneLabel", current.optString("doneLabel", "Tamam"))
        }
        try {
            val host = activity ?: context
            if (host !is Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            host.startActivity(intent)
            call.resolve(JSObject().put("opened", true))
        } catch (error: Exception) {
            call.reject("Alarm penceresi açılamadı: " + (error.message ?: "bilinmeyen hata"))
        }
    }

    /** Kararı (kapat/ertele) çalışan servise iletir; servis sesi keser ve sıradakine geçer. */
    private fun sendDecision(serviceAction: String, alarmAction: String?, minutes: Int) {
        try {
            val intent = Intent(context, AlarmService::class.java).apply {
                action = serviceAction
                if (alarmAction != null) putExtra("action", alarmAction)
                if (minutes > 0) putExtra("minutes", minutes)
            }
            context.startService(intent)
        } catch (error: Exception) {
            android.util.Log.w("FullScreenAlarm", "Alarm kararı iletilemedi", error)
        }
    }

    @PluginMethod
    fun consumeActions(call: PluginCall) {
        val result = JSObject()
        result.put("actions", AlarmActions.consume(context))
        call.resolve(result)
    }
}
