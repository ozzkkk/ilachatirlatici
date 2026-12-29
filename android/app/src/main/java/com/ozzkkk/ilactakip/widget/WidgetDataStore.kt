package com.ozzkkk.ilactakip.widget

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Ana ekran widget'ının uygulama kapalıyken de okuyabildiği kalıcı özet deposu.
 * WebView tarafındaki kayıtları değiştirmez; yalnızca son senkronize edilen salt okunur
 * özeti (sayılar, bugünkü bekleyen dozlar) SharedPreferences'ta tutar.
 *
 * Gizlilik: her kayıt okunurken ve yazılırken normalize edilir. Gizlilik açıksa doz adları
 * kalıcı depoda tutulmaz. Eski şemadaki (ilaç adı/stok içerebilen) kayıtlar silinir.
 */
object WidgetDataStore {
    private const val PREFS = "ilac_widget_prefs"
    private const val KEY_SNAPSHOT = "snapshot"
    private const val MAX_UPCOMING = 100

    data class Upcoming(val atMs: Long, val time: String, val name: String)

    @Synchronized
    fun write(context: Context, snapshot: JSONObject): Boolean {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val clean = sanitize(snapshot) ?: return false
        return prefs.edit().putString(KEY_SNAPSHOT, clean.toString()).commit()
    }

    /**
     * Son kaydı okur. Kayıt güncel şemada değilse (eski sürüm) silinir ve null döner.
     * Güncel ama normalize edilmesi gereken kayıt temizlenip aynı anahtara geri yazılır;
     * yazma başarısızsa hassas kayıt tamamen silinir.
     */
    @Synchronized
    fun read(context: Context): JSONObject? {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_SNAPSHOT, null) ?: return null
        val parsed = try {
            JSONObject(raw)
        } catch (_: Exception) {
            prefs.edit().remove(KEY_SNAPSHOT).commit()
            return null
        }
        val clean = sanitize(parsed)
        if (clean == null) {
            prefs.edit().remove(KEY_SNAPSHOT).commit()
            return null
        }
        val cleanRaw = clean.toString()
        if (cleanRaw != raw) {
            val saved = prefs.edit().putString(KEY_SNAPSHOT, cleanRaw).commit()
            if (!saved) prefs.edit().remove(KEY_SNAPSHOT).commit()
        }
        return clean
    }

    @Synchronized
    fun clear(context: Context): Boolean {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return prefs.edit().remove(KEY_SNAPSHOT).commit()
    }

    /**
     * Ham kaydı yalnızca izinli alanlarla yeniden kurar. Güncel şema değilse null.
     * Gizlilik açıksa doz adları çıkarılır. Aynı girdiyle tekrar çağrılınca çıktı değişmez.
     */
    internal fun sanitize(snapshot: JSONObject): JSONObject? {
        val schema = (snapshot.opt("schema") as? Number)?.toInt()
        if (!WidgetSnapshotPolicy.hasCurrentSchema(schema)) return null
        val privacy = WidgetSnapshotPolicy.privacyOf(snapshot.opt("privacy") as? Boolean)
        val upcomingIn = snapshot.optJSONArray("upcoming") ?: JSONArray()
        val upcomingOut = JSONArray()
        for (index in 0 until minOf(upcomingIn.length(), MAX_UPCOMING)) {
            val item = upcomingIn.optJSONObject(index) ?: continue
            val atMs = (item.opt("atMs") as? Number)?.toLong() ?: continue
            val time = item.optString("time", "").trim()
            if (time.isEmpty()) continue
            val name = if (privacy) "" else item.optString("name", "").trim()
            upcomingOut.put(JSONObject().apply {
                put("atMs", atMs)
                put("time", time)
                put("name", name)
            })
        }
        return JSONObject().apply {
            put("schema", WidgetSnapshotPolicy.SCHEMA_VERSION)
            put("privacy", privacy)
            put("taken", WidgetSnapshotPolicy.count((snapshot.opt("taken") as? Number)?.toInt()))
            put("waiting", WidgetSnapshotPolicy.count((snapshot.opt("waiting") as? Number)?.toInt()))
            put("missed", WidgetSnapshotPolicy.count((snapshot.opt("missed") as? Number)?.toInt()))
            put("upcoming", upcomingOut)
            put("updatedAt", snapshot.optLong("updatedAt", 0L))
        }
    }

    fun isPrivate(snapshot: JSONObject?): Boolean =
        WidgetSnapshotPolicy.privacyOf(snapshot?.opt("privacy") as? Boolean)

    fun taken(snapshot: JSONObject?): Int = WidgetSnapshotPolicy.count(snapshot?.optInt("taken"))
    fun waiting(snapshot: JSONObject?): Int = WidgetSnapshotPolicy.count(snapshot?.optInt("waiting"))
    fun missed(snapshot: JSONObject?): Int = WidgetSnapshotPolicy.count(snapshot?.optInt("missed"))

    fun upcoming(snapshot: JSONObject?): List<Upcoming> {
        val array = snapshot?.optJSONArray("upcoming") ?: return emptyList()
        val out = mutableListOf<Upcoming>()
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            out.add(Upcoming(item.optLong("atMs"), item.optString("time"), item.optString("name")))
        }
        return out
    }
}
