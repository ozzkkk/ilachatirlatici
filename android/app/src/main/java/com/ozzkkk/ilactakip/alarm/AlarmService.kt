package com.ozzkkk.ilactakip.alarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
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
import org.json.JSONObject

/**
 * Alarm çalarken çalışan ön plan servisi: alarm sesini döngüde çalar, titreşim verir ve
 * kilit ekranında tam ekran açılabilen yüksek öncelikli bildirimi gösterir.
 *
 * Tur 32 — tek seferde tek alarm:
 *  - Aynı anda gelen alarmlar üst üste ses/pencere açmaz; **kuyruğa** girer (`AlarmRing`).
 *  - Çalan alarm kaydı cihazda tutulur; uygulama açıldığında `ringing` ile görülür ve
 *    arayüzden ya da bildirimden **durdurulabilir** (pencere açılmasa bile).
 *  - Kapat / ertele / kullandım kararı **burada** işlenir: kayıt (`AlarmActions`), gerekirse
 *    yeni erteleme alarmı (`AlarmScheduler`) ve sıradaki alarmın başlatılması.
 */
class AlarmService : Service() {
    private var player: MediaPlayer? = null
    private var vibrator: Vibrator? = null
    private val handler = Handler(Looper.getMainLooper())
    private val stopTask = Runnable { finishRinging("skipped") }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        createChannel(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val action = intent?.action
        if (action == ACTION_DISMISS) {
            finishRinging(intent.getStringExtra("action") ?: "skipped")
            return START_NOT_STICKY
        }
        if (action == ACTION_SNOOZE) {
            val minutes = intent.getIntExtra("minutes", SNOOZE_MINUTES)
            snoozeCurrent(minutes)
            return START_NOT_STICKY
        }
        val item = AlarmRing.itemFromIntent(intent)
        if (item == null) {
            stopSelf()
            return START_NOT_STICKY
        }
        val current = AlarmRing.current(this)
        if (current != null) {
            // Zaten çalan bir alarm var: yenisini kuyruğa al, sesi/pencereyi bölme.
            val queued = AlarmRing.enqueue(this, item)
            updateNotification(current, queued)
            return START_NOT_STICKY
        }
        AlarmRing.start(this, item)
        ring(item, AlarmRing.queueSize(this))
        return START_NOT_STICKY
    }

    /** Alarmı çalmaya başlatır: ön plan bildirimi + ses + titreşim + pencere (mümkünse). */
    private fun ring(item: JSONObject, queued: Int) {
        val id = item.optString("id")
        val at = item.optLong("at", System.currentTimeMillis())
        val title = item.optString("title", "İlaç zamanı")
        val body = item.optString("body", "")
        val sound = item.optBoolean("sound", true)
        val vibrate = item.optBoolean("vibrate", true)
        val snooze = item.optInt("snooze", 0)
        val doneLabel = item.optString("doneLabel", "Tamam")
        val notification = AlarmNotifier.build(
            this, id, at, title, body, sound, vibrate, snooze, doneLabel, queued
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(AlarmNotifier.NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        } else {
            startForeground(AlarmNotifier.NOTIFICATION_ID, notification)
        }
        // Uygulama kapalıyken tam ekran bildirimi kilit ekranında pencereyi açar.
        val activityIntent = Intent(this, AlarmActivity::class.java).apply {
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
        // Tur 38: Android 14+ "tam ekran bildirim" izni kapalıysa sistem yalnız sesli/ışıklı
        // bildirim gösterir, pencere açılmaz. Durumu günlüğe yaz (uygulama içi izin kartı da
        // bunu kırmızı gösterir) ve pencereyi yine de doğrudan açmayı dene.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (!manager.canUseFullScreenIntent()) {
                Log.w(TAG, "Tam ekran bildirim izni kapalı: kilit ekranında alarm penceresi açılmaz")
            }
        }
        try {
            startActivity(activityIntent)
        } catch (error: Exception) {
            Log.w(TAG, "Alarm penceresi açılamadı (tam ekran bildirimi kullanılacak)", error)
        }
        startRinging(sound, vibrate)
        handler.removeCallbacks(stopTask)
        handler.postDelayed(stopTask, MAX_RINGING_MS)
    }

    /** Bildirim metnini kuyruk sayısıyla tazeler (çalan alarm aynı kalır). */
    private fun updateNotification(item: JSONObject, queued: Int) {
        try {
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.notify(
                AlarmNotifier.NOTIFICATION_ID,
                AlarmNotifier.build(
                    this,
                    item.optString("id"),
                    item.optLong("at", System.currentTimeMillis()),
                    item.optString("title", "İlaç zamanı"),
                    item.optString("body", ""),
                    item.optBoolean("sound", true),
                    item.optBoolean("vibrate", true),
                    item.optInt("snooze", 0),
                    item.optString("doneLabel", "Tamam"),
                    queued
                )
            )
        } catch (error: Exception) {
            Log.w(TAG, "Bildirim tazelenemedi", error)
        }
    }

    /** Karar verildi: kaydet (gerekirse erteleme kur), sesi kes, kuyruktaki sıradakini çal. */
    private fun finishRinging(action: String) {
        val current = AlarmRing.current(this)
        // Tur 42 (#88): erteleme kaydı YALNIZ snoozeCurrent() içinde dakika ve yeni alarm
        // saatiyle birlikte yapılır. Burada ikinci bir kayıt oluşursa web katmanı iki kaydı
        // da işler: 10/15 dk erteleme 5 dk'ya düşer ve sayaç iki kez artar (rapor bulgusu 2.1).
        if (current != null && action != "snoozed") {
            val id = current.optString("id")
            if (id.isNotEmpty()) AlarmActions.record(this, id, action)
        }
        stopSound()
        AlarmNotifier.cancel(this)
        handler.removeCallbacks(stopTask)
        val next = AlarmRing.finish(this)
        if (next == null) {
            stopForegroundCompat()
            stopSelf()
            return
        }
        ring(next, AlarmRing.queueSize(this))
    }

    /** Erteleme: karar kaydı + yeni alarm (5/10/15 dk), sonra sesi kes ve sıradakine geç. */
    private fun snoozeCurrent(minutes: Int) {
        val current = AlarmRing.current(this)
        if (current == null) {
            stopSelf()
            return
        }
        val id = current.optString("id")
        val snoozeCount = current.optInt("snooze", 0)
        val nextAt = System.currentTimeMillis() + minutes.coerceIn(1, 60) * 60000L
        AlarmActions.record(this, id, "snoozed", minutes, nextAt)
        AlarmScheduler.schedule(
            this,
            id,
            nextAt,
            current.optString("title", "İlaç zamanı"),
            current.optString("body", ""),
            current.optBoolean("sound", true),
            current.optBoolean("vibrate", true),
            snoozeCount + 1,
            current.optString("doneLabel", "Tamam")
        )
        finishRinging("snoozed")
    }

    private fun stopSound() {
        try { player?.stop() } catch (error: Exception) { Log.w(TAG, "Ses durdurulamadı", error) }
        try { player?.release() } catch (error: Exception) { Log.w(TAG, "Ses bırakılamadı", error) }
        player = null
        try { vibrator?.cancel() } catch (error: Exception) { Log.w(TAG, "Titreşim durdurulamadı", error) }
        vibrator = null
    }

    private fun stopForegroundCompat() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE)
            else @Suppress("DEPRECATION") stopForeground(true)
        } catch (error: Exception) {
            Log.w(TAG, "Ön plan durdurulamadı", error)
        }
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
        stopSound()
        super.onDestroy()
    }

    companion object {
        const val ACTION_START = "com.ozzkkk.ilactakip.action.ALARM_START"
        /** Bildirimden/pencereden "kapat" kararı. `action` ekstrası: taken · skipped · missed. */
        const val ACTION_DISMISS = "com.ozzkkk.ilactakip.action.ALARM_DISMISS"
        /** Bildirimden/pencereden "ertele" kararı. `minutes` ekstrası: 5 · 10 · 15. */
        const val ACTION_SNOOZE = "com.ozzkkk.ilactakip.action.ALARM_SNOOZE"
        private const val TAG = "AlarmService"
        private const val CHANNEL_ID = "ilac_alarm_full_screen"
        private const val MAX_RINGING_MS = 10 * 60 * 1000L
        private const val SNOOZE_MINUTES = 10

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
