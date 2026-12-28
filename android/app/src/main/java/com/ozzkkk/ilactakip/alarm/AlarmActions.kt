package com.ozzkkk.ilactakip.alarm

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Tam ekran alarm penceresinde verilen kararları (kullandım / ertele / kapat) saklar.
 * Web katmanı uygulama öne geldiğinde consume() ile bu kararları alıp kendi kaydına işler.
 *
 * Güvenilirlik:
 *  - @Synchronized ile eşzamanlı record()/consume() yarışları engellenir.
 *  - commit() ile diske eşzamanlı yazılır (işlem kapanmadan veri kaybı olmaz).
 *  - LIMIT 500 olarak genişletildi; normal kullanımda eski kararlar sessizce düşmez.
 *  - İsteğe bağlı güvenli okuma/onay için peek() ve removeByIds() yardımcıları eklendi.
 */
object AlarmActions {
    private const val PREFS = "ilac_alarm_actions"
    private const val KEY = "pending"
    private const val LIMIT = 500

    /**
     * Kararı kaydeder. Ertelemede `minutes` ve `nextAt` (yeni alarm zamanı) da yazılır;
     * web katmanı ertelemeyi bu saatten planlar (Tur 32: 5/10/15 dk seçenekleri).
     */
    @Synchronized
    fun record(context: Context, id: String, action: String, minutes: Int = 0, nextAt: Long = 0L) {
        val preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val array = try { JSONArray(preferences.getString(KEY, "[]")) } catch (error: Exception) { JSONArray() }
        array.put(
            JSONObject().apply {
                put("id", id)
                put("action", action)
                put("at", System.currentTimeMillis())
                if (minutes > 0) put("minutes", minutes)
                if (nextAt > 0L) put("nextAt", nextAt)
            }
        )
        val trimmed = if (array.length() > LIMIT) {
            JSONArray().also { target -> for (index in array.length() - LIMIT until array.length()) target.put(array.opt(index)) }
        } else array
        preferences.edit().putString(KEY, trimmed.toString()).commit()
    }

    /** Bekleyen kararları silmeden okur (üst katman kalıcı yazma onayı sonrası silebilir). */
    @Synchronized
    fun peek(context: Context): JSONArray {
        val preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return try { JSONArray(preferences.getString(KEY, "[]")) } catch (error: Exception) { JSONArray() }
    }

    /** Verilen zaman damgası (`at`) listesiyle eşleşen işlenmiş kararları kuyruktan temizler. */
    @Synchronized
    fun removeProcessed(context: Context, processedTimestamps: Set<Long>) {
        if (processedTimestamps.isEmpty()) return
        val preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val array = try { JSONArray(preferences.getString(KEY, "[]")) } catch (error: Exception) { JSONArray() }
        val kept = JSONArray()
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            val at = item.optLong("at", -1L)
            if (at !in processedTimestamps) kept.put(item)
        }
        if (kept.length() == 0) {
            preferences.edit().remove(KEY).commit()
        } else {
            preferences.edit().putString(KEY, kept.toString()).commit()
        }
    }

    @Synchronized
    fun consume(context: Context): JSONArray {
        val preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val array = try { JSONArray(preferences.getString(KEY, "[]")) } catch (error: Exception) { JSONArray() }
        preferences.edit().remove(KEY).commit()
        return array
    }
}
