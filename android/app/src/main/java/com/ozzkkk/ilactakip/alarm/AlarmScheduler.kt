package com.ozzkkk.ilactakip.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject

/**
 * Tam ekran alarmların AlarmManager ile planlanması.
 * - Android 5+ : setAlarmClock (tam zamanlı, sistem saat simgesiyle birlikte)
 * - İzin yoksa  : setExactAndAllowWhileIdle, o da olmazsa yaklaşık set()
 * Planlanan alarmlar reboot sonrası yeniden kurulabilsin diye SharedPreferences'ta tutulur.
 */
object AlarmScheduler {
    private const val TAG = "AlarmScheduler"
    private const val PREFS = "ilac_alarm_prefs"
    private const val KEY_ALARMS = "alarms"

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun readAll(context: Context): MutableMap<String, JSONObject> {
        val map = linkedMapOf<String, JSONObject>()
        val raw = prefs(context).getString(KEY_ALARMS, null) ?: return map
        try {
            val array = JSONArray(raw)
            for (index in 0 until array.length()) {
                val item = array.optJSONObject(index) ?: continue
                map[item.optString("key")] = item
            }
        } catch (error: Exception) {
            Log.w(TAG, "Kayıtlı alarmlar okunamadı", error)
        }
        return map
    }

    private fun writeAll(context: Context, map: Map<String, JSONObject>) {
        val array = JSONArray()
        map.values.forEach { array.put(it) }
        prefs(context).edit().putString(KEY_ALARMS, array.toString()).commit()
    }

    private fun requestCode(id: String, at: Long): Int = (id + "|" + at).hashCode()

    private fun alarmIntent(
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
        val intent = Intent(context, AlarmReceiver::class.java).apply {
            action = AlarmReceiver.ACTION_ALARM
            // Aynı hatırlatıcının farklı zamanları ayrı PendingIntent olsun diye benzersiz data.
            data = Uri.parse("ilacalarm://" + Uri.encode(id) + "/" + at)
            putExtra("id", id)
            putExtra("at", at)
            putExtra("title", title)
            putExtra("body", body)
            putExtra("sound", sound)
            putExtra("vibrate", vibrate)
            putExtra("snooze", snooze)
            putExtra("doneLabel", doneLabel)
        }
        return PendingIntent.getBroadcast(
            context,
            requestCode(id, at),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /** Alarmı kurar; tam zamanlı kurulabildiyse true döner (yaklaşık alarmda false). */
    fun schedule(
        context: Context,
        id: String,
        at: Long,
        title: String,
        body: String,
        sound: Boolean,
        vibrate: Boolean,
        snooze: Int,
        doneLabel: String = "Tamam"
    ): Boolean {
        if (id.isBlank() || at <= System.currentTimeMillis()) return false
        val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pending = alarmIntent(context, id, at, title, body, sound, vibrate, snooze, doneLabel)
        val showActivityIntent = Intent(context, AlarmActivity::class.java).apply {
            putExtra("id", id)
            putExtra("at", at)
            putExtra("title", title)
            putExtra("body", body)
            putExtra("sound", sound)
            putExtra("vibrate", vibrate)
            putExtra("snooze", snooze)
            putExtra("doneLabel", doneLabel)
        }
        showActivityIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val showIntent = PendingIntent.getActivity(
            context,
            requestCode(id, at),
            showActivityIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        // exact=false: "Alarmlar ve hatırlatıcılar" izni yok, alarm yaklaşık kuruldu.
        var exact = true
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                // Çalar saat olarak kurulur: tam zamanlıdır ve "Rahatsız etme"den muaftır.
                manager.setAlarmClock(AlarmManager.AlarmClockInfo(at, showIntent), pending)
            } else {
                manager.setExact(AlarmManager.RTC_WAKEUP, at, pending)
            }
        } catch (error: SecurityException) {
            Log.w(TAG, "Tam zamanlı alarm izni yok, uyanık tutan tam zamanlı alarm deneniyor", error)
            exact = false
            try {
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
                exact = true
            } catch (fallback: Exception) {
                Log.w(TAG, "setExactAndAllowWhileIdle başarısız, uyanık tutan alarm deneniyor", fallback)
                try {
                    // Uyku (Doze) sırasında da çalışır; tam zamanlı değildir (en fazla 9 dk kayar).
                    manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
                } catch (idle: Exception) {
                    Log.w(TAG, "setAndAllowWhileIdle başarısız, set() kullanılıyor", idle)
                    try {
                        manager.set(AlarmManager.RTC_WAKEUP, at, pending)
                    } catch (last: Exception) {
                        Log.w(TAG, "Alarm kurulamadı", last)
                        return false
                    }
                }
            }
        } catch (error: Exception) {
            Log.w(TAG, "Alarm kurulamadı", error)
            return false
        }
        val all = readAll(context)
        all[id + "@" + at] = JSONObject().apply {
            put("key", id + "@" + at)
            put("id", id)
            put("at", at)
            put("title", title)
            put("body", body)
            put("sound", sound)
            put("vibrate", vibrate)
            put("snooze", snooze)
            put("doneLabel", doneLabel)
        }
        writeAll(context, all)
        return exact
    }

    fun cancel(context: Context, id: String) {
        val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val all = readAll(context)
        val keys = all.filterValues { it.optString("id") == id }.keys.toList()
        for (key in keys) {
            val item = all[key] ?: continue
            val at = item.optLong("at", 0L)
            if (at <= 0L) continue
            manager.cancel(
                alarmIntent(
                    context, id, at,
                    item.optString("title", ""), item.optString("body", ""),
                    item.optBoolean("sound", true), item.optBoolean("vibrate", true), item.optInt("snooze", 0),
                    item.optString("doneLabel", "Tamam")
                )
            )
            all.remove(key)
        }
        writeAll(context, all)
    }

    fun cancelAll(context: Context) {
        val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val all = readAll(context)
        for (item in all.values) {
            val id = item.optString("id")
            val at = item.optLong("at", 0L)
            if (id.isBlank() || at <= 0L) continue
            manager.cancel(
                alarmIntent(
                    context, id, at,
                    item.optString("title", ""), item.optString("body", ""),
                    item.optBoolean("sound", true), item.optBoolean("vibrate", true), item.optInt("snooze", 0),
                    item.optString("doneLabel", "Tamam")
                )
            )
        }
        writeAll(context, emptyMap())
    }

    /** Cihaz yeniden başladıktan sonra gelecekteki alarmları yeniden kurar. */
    fun rescheduleAll(context: Context) {
        val now = System.currentTimeMillis()
        // Tur 42 (#88): güvenli yeniden planlama (rapor bulgusu 2.4). Depo başta
        // BOŞALTILMAZ: eski "önce temizle, sonra kur" sırasında kurulum ortasında hata
        // olsaydı henüz kurulmamış alarmlar kayboluyordu. Artık yalnız geçmişi geçen
        // (veya kimliği boş) kayıtlar depodan düşer; kurulumu başarısız olan kayıt
        // depoda kalır ve bir sonraki rescheduleAll'da yeniden denenir.
        val all = readAll(context)
        val drop = all.filterValues { it.optLong("at", 0L) <= now || it.optString("id").isBlank() }.keys.toList()
        if (drop.isNotEmpty()) {
            for (key in drop) all.remove(key)
            writeAll(context, all)
        }
        for (item in all.values.toList()) {
            try {
                schedule(
                    context,
                    item.optString("id"),
                    item.optLong("at", 0L),
                    item.optString("title", ""),
                    item.optString("body", ""),
                    item.optBoolean("sound", true),
                    item.optBoolean("vibrate", true),
                    item.optInt("snooze", 0),
                    item.optString("doneLabel", "Tamam")
                )
            } catch (error: Exception) {
                Log.w(TAG, "Alarm yeniden kurulamadı, kayıt korunuyor: " + item.optString("id"), error)
            }
        }
    }

    fun canScheduleExact(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
        val manager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        return manager.canScheduleExactAlarms()
    }
}
