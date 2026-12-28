package com.ozzkkk.ilactakip.alarm

import android.content.Context
import android.content.Intent
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject

/**
 * Çalan alarmın ve sıradaki alarmların kaydı (Tur 32).
 *
 * Neden gerekli: aynı dakikaya birden çok alarm düşebiliyor (aynı ilacı günde 2 kez ya da
 * aynı saatte 4 ilaç). Önce her alarm kendi sesini ve penceresini açıyordu; pencere
 * açılmadığında da sesin durdurulacağı bir yer kalmıyordu. Artık:
 *
 *  - **Tek çalan alarm** olur; aynı anda gelenler kuyruğa girer (`queue`).
 *  - Çalan alarm kaydı cihazda saklanır: uygulama kapanıp açılsa da "hâlâ çalıyor" bilinir,
 *    arayüzden kapatılabilir.
 *  - Kapat/ertele kararından sonra kuyruktaki sıradaki alarm otomatik başlar.
 */
object AlarmRing {
    private const val PREFS = "ilac_alarm_ring"
    private const val TAG = "AlarmRing"
    private const val KEY_CURRENT = "current"
    private const val KEY_QUEUE = "queue"
    private const val QUEUE_LIMIT = 12

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Şu an çalan alarm; çalmıyorsa null. */
    fun current(context: Context): JSONObject? {
        val raw = prefs(context).getString(KEY_CURRENT, null) ?: return null
        return try { JSONObject(raw) } catch (error: Exception) { null }
    }

    fun queue(context: Context): List<JSONObject> {
        val raw = prefs(context).getString(KEY_QUEUE, "[]") ?: "[]"
        return try {
            val array = JSONArray(raw)
            (0 until array.length()).mapNotNull { array.optJSONObject(it) }
        } catch (error: Exception) { emptyList() }
    }

    fun queueSize(context: Context): Int = queue(context).size

    fun isRinging(context: Context): Boolean = current(context) != null

    fun start(context: Context, item: JSONObject) {
        prefs(context).edit().putString(KEY_CURRENT, item.toString()).apply()
    }

    /** Çalmakta olan alarm varken gelen alarmı kuyruğa ekler; kuyruk uzunluğunu döndürür. */
    fun enqueue(context: Context, item: JSONObject): Int {
        val list = queue(context).toMutableList()
        // Aynı alarm (aynı kimlik + zaman) iki kez kuyruğa girmesin.
        val key = item.optString("id") + "@" + item.optLong("at")
        if (list.any { it.optString("id") + "@" + it.optLong("at") == key }) return list.size
        list.add(item)
        // Tur 42 (#88): kuyruk dolduğunda en eski alarm sessizce silinmez; "missed" olarak
        // işaretlenir. Web katmanı consume'da bu kaydı doz geçmişine "Kaçırıldı" yazar —
        // böylece kuyruk dışında kalan alarm görünmez şekilde kaybolmaz (rapor bulgusu 2.3).
        while (list.size > QUEUE_LIMIT) {
            val dropped = list.removeAt(0)
            Log.w(TAG, "Alarm kuyruğu doldu, en eski alarm kaçırıldı olarak işaretleniyor: " + dropped.optString("id"))
            AlarmActions.record(context, dropped.optString("id"), "missed")
        }
        val array = JSONArray()
        list.forEach { array.put(it) }
        prefs(context).edit().putString(KEY_QUEUE, array.toString()).apply()
        return list.size
    }

    /** Çalan alarmı kapatır; kuyrukta alarm varsa sıradakini çalar olarak döndürür. */
    fun finish(context: Context): JSONObject? {
        val list = queue(context).toMutableList()
        val next = if (list.isNotEmpty()) list.removeAt(0) else null
        val array = JSONArray()
        list.forEach { array.put(it) }
        val editor = prefs(context).edit().putString(KEY_QUEUE, array.toString())
        if (next != null) editor.putString(KEY_CURRENT, next.toString()) else editor.remove(KEY_CURRENT)
        editor.apply()
        return next
    }

    /** Her şeyi temizler (alarmlar iptal edilirken). */
    fun clear(context: Context) {
        prefs(context).edit().remove(KEY_CURRENT).remove(KEY_QUEUE).apply()
    }

    /** Alarm bilgisini niyetten JSON'a çevirir (alarm kaydı tek biçimde tutulsun). */
    fun itemFromIntent(intent: Intent?): JSONObject? {
        intent ?: return null
        val id = intent.getStringExtra("id") ?: return null
        if (id.isEmpty()) return null
        return JSONObject().apply {
            put("id", id)
            put("at", intent.getLongExtra("at", System.currentTimeMillis()))
            put("title", intent.getStringExtra("title") ?: "İlaç zamanı")
            put("body", intent.getStringExtra("body") ?: "")
            put("sound", intent.getBooleanExtra("sound", true))
            put("vibrate", intent.getBooleanExtra("vibrate", true))
            put("snooze", intent.getIntExtra("snooze", 0))
            put("doneLabel", intent.getStringExtra("doneLabel") ?: "Tamam")
        }
    }
}
