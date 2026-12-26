package com.ozzkkk.ilactakip.alarm

import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/**
 * Tam ekran alarm bildirimi (Tur 31).
 *
 * Android 12+ arka planda ön plan servisi başlatmayı kısıtlar; bu yüzden AlarmReceiver
 * servisi başlatamazsa aynı bildirim doğrudan buradan gösterilir. Bildirim yüksek
 * öncelikli + `setFullScreenIntent` olduğu için kilit ekranında pencere açılabilir,
 * kanal sesi de çalar. AlarmService de aynı bildirimi kullanır (tek kimlik, çift bildirim yok).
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
        doneLabel: String
    ): Notification {
        val content = contentIntent(context, id, at, title, body, sound, vibrate, snooze, doneLabel)
        return NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(content)
            .setFullScreenIntent(content, true)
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
