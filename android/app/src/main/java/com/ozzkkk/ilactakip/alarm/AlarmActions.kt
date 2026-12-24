package com.ozzkkk.ilactakip.alarm

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Tam ekran alarm penceresinde verilen kararları (kullandım / ertele / kapat) saklar.
 * Web katmanı uygulama öne geldiğinde consume() ile bu kararları alıp kendi kaydına işler.
 */
object AlarmActions {
    private const val PREFS = "ilac_alarm_actions"
    private const val KEY = "pending"
    private const val LIMIT = 50

    fun record(context: Context, id: String, action: String) {
        val preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val array = try { JSONArray(preferences.getString(KEY, "[]")) } catch (error: Exception) { JSONArray() }
        array.put(
            JSONObject().apply {
                put("id", id)
                put("action", action)
                put("at", System.currentTimeMillis())
            }
        )
        val trimmed = if (array.length() > LIMIT) {
            JSONArray().also { target -> for (index in array.length() - LIMIT until array.length()) target.put(array.opt(index)) }
        } else array
        preferences.edit().putString(KEY, trimmed.toString()).apply()
    }

    fun consume(context: Context): JSONArray {
        val preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val array = try { JSONArray(preferences.getString(KEY, "[]")) } catch (error: Exception) { JSONArray() }
        preferences.edit().remove(KEY).apply()
        return array
    }
}
