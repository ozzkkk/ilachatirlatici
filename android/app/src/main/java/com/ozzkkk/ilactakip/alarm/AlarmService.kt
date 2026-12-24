package com.ozzkkk.ilactakip.alarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.Log
import androidx.core.app.NotificationCompat

/**
 * Alarm çalarken çalışan ön plan servisi: alarm sesini döngüde çalar, titreşim verir ve
 * kilit ekranında tam ekran açılabilen yüksek öncelikli bildirimi gösterir.
 */
class AlarmService : Service() {
    private var player: MediaPlayer? = null
    private var vibrator: Vibrator? = null
    private val handler = Handler(Looper.getMainLooper())
    private val stopTask = Runnable { stopSelf() }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        createChannel(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val id = intent?.getStringExtra("id") ?: ""
        val at = intent?.getLongExtra("at", System.currentTimeMillis()) ?: System.currentTimeMillis()
        val title = intent?.getStringExtra("title") ?: "İlaç zamanı"
        val body = intent?.getStringExtra("body") ?: ""
        val sound = intent?.getBooleanExtra("sound", true) ?: true
        val vibrate = intent?.getBooleanExtra("vibrate", true) ?: true
        val snooze = intent?.getIntExtra("snooze", 0) ?: 0
        val doneLabel = intent?.getStringExtra("doneLabel") ?: "Tamam"
        if (id.isBlank()) {
            stopSelf()
            return START_NOT_STICKY
        }
        val activityIntent = Intent(this, AlarmActivity::class.java).apply {
            putExtra("id", id)
            putExtra("at", at)
            putExtra("title", title)
            putExtra("body", body)
            putExtra("sound", sound)
            putExtra("vibrate", vibrate)
            putExtra("snooze", snooze)
            putExtra("doneLabel", doneLabel)
        }
        activityIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val contentIntent = PendingIntent.getActivity(
            this,
            (id + "|" + at).hashCode(),
            activityIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = buildNotification(title, body, contentIntent)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
        // Uygulama kapalıyken tam ekran bildirimi kilit ekranında pencereyi açar.
        try {
            activityIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(activityIntent)
        } catch (error: Exception) {
            Log.w(TAG, "Alarm penceresi açılamadı (tam ekran bildirimi kullanılacak)", error)
        }
        startRinging(sound, vibrate)
        handler.removeCallbacks(stopTask)
        handler.postDelayed(stopTask, MAX_RINGING_MS)
        return START_NOT_STICKY
    }

    private fun buildNotification(title: String, body: String, contentIntent: PendingIntent): Notification {
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(contentIntent)
            .setFullScreenIntent(contentIntent, true)
            .build()
    }

    private fun startRinging(sound: Boolean, vibrate: Boolean) {
        if (sound) {
            try {
                val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                    ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
                val mediaPlayer = MediaPlayer()
                mediaPlayer.setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                mediaPlayer.setDataSource(this, uri)
                mediaPlayer.isLooping = true
                mediaPlayer.prepare()
                mediaPlayer.start()
                player = mediaPlayer
            } catch (error: Exception) {
                Log.w(TAG, "Alarm sesi çalınamadı", error)
            }
        }
        if (vibrate) {
            try {
                val vibration = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                if (vibration != null && vibration.hasVibrator()) {
                    val pattern = longArrayOf(0, 600, 500, 600, 900)
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        vibration.vibrate(VibrationEffect.createWaveform(pattern, 0))
                    } else {
                        @Suppress("DEPRECATION")
                        vibration.vibrate(pattern, 0)
                    }
                    vibrator = vibration
                }
            } catch (error: Exception) {
                Log.w(TAG, "Titreşim başlatılamadı", error)
            }
        }
    }

    override fun onDestroy() {
        handler.removeCallbacks(stopTask)
        try { player?.stop() } catch (error: Exception) { Log.w(TAG, "Ses durdurulamadı", error) }
        try { player?.release() } catch (error: Exception) { Log.w(TAG, "Ses bırakılamadı", error) }
        player = null
        try { vibrator?.cancel() } catch (error: Exception) { Log.w(TAG, "Titreşim durdurulamadı", error) }
        vibrator = null
        super.onDestroy()
    }

    companion object {
        const val ACTION_START = "com.ozzkkk.ilactakip.action.ALARM_START"
        private const val TAG = "AlarmService"
        private const val CHANNEL_ID = "ilac_alarm_full_screen"
        private const val NOTIFICATION_ID = 4201
        private const val MAX_RINGING_MS = 10 * 60 * 1000L

        fun createChannel(context: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (manager.getNotificationChannel(CHANNEL_ID) != null) return
            val channel = NotificationChannel(CHANNEL_ID, "İlaç alarmı", NotificationManager.IMPORTANCE_HIGH).apply {
                description = "İlaç kullanım ve randevu alarmları"
                setSound(
                    RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                )
                enableVibration(true)
                vibrationPattern = longArrayOf(0, 600, 500, 600, 900)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                try {
                    // "Rahatsız etme" izni verilmişse alarm bu modda da çalsın.
                    setBypassDnd(true)
                } catch (error: SecurityException) {
                    Log.w(TAG, "Rahatsız etme muafiyeti verilmedi", error)
                }
            }
            manager.createNotificationChannel(channel)
        }
    }
}
