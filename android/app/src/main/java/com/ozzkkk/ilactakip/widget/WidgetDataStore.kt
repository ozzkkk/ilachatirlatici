package com.ozzkkk.ilactakip.widget

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Ana ekran widget'ının uygulama kapalıyken de okuyabildiği kalıcı özet deposu.
 * WebView tarafındaki ilaç kayıtlarını değiştirmez; yalnızca son senkronize edilen
 * salt okunur özet görüntüsünü SharedPreferences'ta tutar.
 */
object WidgetDataStore {
    private const val PREFS = "ilac_widget_prefs"
    private const val KEY_SNAPSHOT = "snapshot"

    @Synchronized
    fun write(context: Context, snapshot: JSONObject): Boolean {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return prefs.edit().putString(KEY_SNAPSHOT, snapshot.toString()).commit()
    }

    @Synchronized
    fun read(context: Context): JSONObject? {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_SNAPSHOT, null) ?: return null
        return try {
            JSONObject(raw)
        } catch (_: Exception) {
            null
        }
    }

    @Synchronized
    fun clear(context: Context): Boolean {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return prefs.edit().remove(KEY_SNAPSHOT).commit()
    }

    fun medicines(snapshot: JSONObject?): JSONArray =
        snapshot?.optJSONArray("medicines") ?: JSONArray()

    fun todayItems(snapshot: JSONObject?): JSONArray =
        snapshot?.optJSONArray("todayItems") ?: JSONArray()

    /**
     * Gizlilik (notificationPrivacy) açık mı? Anahtar yoksa (eski/bozuk veri) güvenli
     * tarafta kalınır ve ilaç adları gösterilmez.
     */
    fun isPrivate(snapshot: JSONObject?): Boolean =
        snapshot?.optBoolean("privacy", true) ?: true

    fun medicineCount(snapshot: JSONObject?): Int {
        if (snapshot == null) return 0
        return if (snapshot.has("medicineCount")) snapshot.optInt("medicineCount", 0) else medicines(snapshot).length()
    }

    fun todayCount(snapshot: JSONObject?): Int {
        if (snapshot == null) return 0
        return if (snapshot.has("todayCount")) snapshot.optInt("todayCount", 0) else todayItems(snapshot).length()
    }
}
