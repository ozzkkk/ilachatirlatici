package com.ozzkkk.ilactakip.alarm

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/**
 * Tam ekran alarm bildirimi.
 *
 * Android 12+ arka planda ön plan servisi başlatmayı kısıtlar; bu yüzden AlarmReceiver
 * servisi başlatamazsa aynı bildirim doğrudan buradan gösterilir. Bildirim yüksek
 * öncelikli + `setFullScreenIntent` olduğu için kilit ekranında pencere açılabilir,
 * kanal sesi de çalar. AlarmService de aynı bildirimi kullanır (tek kimlik, çift bildirim yok).
 *
 * Tur 32: bildirime **Kapat** ve **10 dk ertele** düğmeleri eklendi. Böylece alarm penceresi
 * açılamasa bile (arka plan kısıtı) ses bildirimden durdurulabilir; sırada bekleyen alarm
 * varsa başlıkta sayısı yazar.
 */
object AlarmNotifier {
    const val NOTIFICATION_ID = 4201
    private const val CHANNEL_ID = "ilac_alarm_full_screen"

    /** Alarm penceresini açan niyet (kilit ekranında tam ekran). */
    private fun contentIntent(
        context: Context,
        id: String,
        at: Long,
        title: String,
        body: String,
        sound: Boolean,
        vibrate: Boolean,
        snooze: Int,
        doneLabel: String
    ): PendingIntent {
        val intent = Intent(context, AlarmActivity::class.java).apply {
            putExtra("id", id)
            putExtra("at", at)
            putExtra("title", title)
            putExtra("body", body)
            putExtra("sound", sound)
            putExtra("vibrate", vibrate)
            putExtra("snooze", snooze)
            putExtra("doneLabel", doneLabel)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        return PendingIntent.getActivity(
            context,
            (id + "|" + at).hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /** Servise karar gönderen niyet (bildirim düğmeleri). */
    private fun decisionIntent(context: Context, action: String, minutes: Int = 0): PendingIntent {
        val intent = Intent(context, AlarmService::class.java).apply {
            this.action = action
            if (minutes > 0) putExtra("minutes", minutes)
        }
        return PendingIntent.getService(
            context,
            (action + "|" + minutes).hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /** Yüksek öncelikli, tam ekran izinli alarm bildirimi. */
    fun build(
        context: Context,
        id: String,
        at: Long,
        title: String,
        body: String,
        sound: Boolean,
        vibrate: Boolean,
        snooze: Int,
        doneLabel: String,
        queued: Int = 0
    ): Notification {
        val content = contentIntent(context, id, at, title, body, sound, vibrate, snooze, doneLabel)
        val suffix = if (queued > 0) " · " + queued + " alarm sırada" else ""
        return NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title + suffix)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(content)
            .setFullScreenIntent(content, true)
            // Penceresi açılmayan cihazlarda sesi buradan durdurabilmek için düğmeler.
            .addAction(0, "Kapat", decisionIntent(context, AlarmService.ACTION_DISMISS))
            .addAction(0, "10 dk ertele", decisionIntent(context, AlarmService.ACTION_SNOOZE, 10))
            .build()
    }

    /**
     * Servis başlatılamadığında kullanılan yedek yol: bildirimi doğrudan gösterir.
     * Kanal hazır değilse oluşturulur. Bildirim izni yoksa sessizce döner.
     */
    fun post(
        context: Context,
        id: String,
        at: Long,
        title: String,
        body: String,
        sound: Boolean,
        vibrate: Boolean,
        snooze: Int,
        doneLabel: String
    ) {
        try {
            AlarmService.createChannel(context)
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.notify(
                NOTIFICATION_ID,
                build(context, id, at, title, body, sound, vibrate, snooze, doneLabel)
            )
        } catch (error: Exception) {
            android.util.Log.w("AlarmNotifier", "Alarm bildirimi gösterilemedi", error)
        }
    }

    fun cancel(context: Context) {
        try {
            NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
        } catch (error: Exception) {
            android.util.Log.w("AlarmNotifier", "Alarm bildirimi kaldırılamadı", error)
        }
    }
}
