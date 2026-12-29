package com.ozzkkk.ilactakip.widget

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.TimeZone

/**
 * Ana ekran widget'ının uygulama kapalıyken de okuyabildiği kalıcı özet deposu.
 * WebView tarafındaki kayıtları değiştirmez; yalnızca son senkronize edilen salt okunur
 * özeti (gün blokları: sayılar ve bekleyen dozlar) SharedPreferences'ta tutar.
 *
 * Gün seçimi: widget yalnızca cihaz saatine göre BUGÜNÜN gün anahtarına ait bloğu gösterir.
 * Bugünün bloğu yoksa eski gün verisi gösterilmez.
 *
 * Gizlilik: her kayıt okunurken ve yazılırken normalize edilir. Gizlilik açıksa doz adları
 * kalıcı depoda tutulmaz. Eski şemadaki kayıtlar silinir.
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
     * Gizlilik açıksa doz adları çıkarılır. Gün blokları tekrarsız ve sınırlı tutulur.
     * Aynı girdiyle tekrar çağrılınca çıktı değişmez.
     */
    internal fun sanitize(snapshot: JSONObject): JSONObject? {
        val schema = (snapshot.opt("schema") as? Number)?.toInt()
        if (!WidgetSnapshotPolicy.hasCurrentSchema(schema)) return null
        val privacy = WidgetSnapshotPolicy.privacyOf(snapshot.opt("privacy") as? Boolean)
        val daysIn = snapshot.optJSONArray("days") ?: JSONArray()
        val daysOut = JSONArray()
        val seen = mutableSetOf<String>()
        for (index in 0 until daysIn.length()) {
            if (daysOut.length() >= WidgetSnapshotPolicy.MAX_DAYS) break
            val item = daysIn.optJSONObject(index) ?: continue
            val day = item.optString("day", "")
            if (!WidgetSnapshotPolicy.isValidDayKey(day) || !seen.add(day)) continue
            daysOut.put(sanitizeDay(item, day, privacy))
        }
        return JSONObject().apply {
            put("schema", WidgetSnapshotPolicy.SCHEMA_VERSION)
            put("privacy", privacy)
            put("days", daysOut)
            put("updatedAt", snapshot.optLong("updatedAt", 0L))
        }
    }

    private fun sanitizeDay(item: JSONObject, day: String, privacy: Boolean): JSONObject {
        val upcomingIn = item.optJSONArray("upcoming") ?: JSONArray()
        val upcomingOut = JSONArray()
        for (index in 0 until minOf(upcomingIn.length(), MAX_UPCOMING)) {
            val entry = upcomingIn.optJSONObject(index) ?: continue
            val atMs = (entry.opt("atMs") as? Number)?.toLong() ?: continue
            val time = entry.optString("time", "").trim()
            if (time.isEmpty()) continue
            val name = if (privacy) "" else entry.optString("name", "").trim()
            upcomingOut.put(JSONObject().apply {
                put("atMs", atMs)
                put("time", time)
                put("name", name)
            })
        }
        return JSONObject().apply {
            put("day", day)
            put("taken", WidgetSnapshotPolicy.count((item.opt("taken") as? Number)?.toInt()))
            put("waiting", WidgetSnapshotPolicy.count((item.opt("waiting") as? Number)?.toInt()))
            put("missed", WidgetSnapshotPolicy.count((item.opt("missed") as? Number)?.toInt()))
            put("upcoming", upcomingOut)
        }
    }

    /**
     * Bugünün (cihaz saatine göre) gün bloğu. Bugüne ait blok yoksa null:
     * eski günün verisi yeni günmüş gibi gösterilmez.
     */
    fun todayBlock(
        snapshot: JSONObject?,
        nowMs: Long,
        zone: TimeZone = TimeZone.getDefault()
    ): JSONObject? {
        val days = snapshot?.optJSONArray("days") ?: return null
        val keys = (0 until days.length()).map { days.optJSONObject(it)?.optString("day", "") ?: "" }
        val index = WidgetSnapshotPolicy.dayIndex(keys, WidgetSnapshotPolicy.dayKeyOf(nowMs, zone))
        return if (index >= 0) days.optJSONObject(index) else null
    }

    fun isPrivate(snapshot: JSONObject?): Boolean =
        WidgetSnapshotPolicy.privacyOf(snapshot?.opt("privacy") as? Boolean)

    fun taken(block: JSONObject?): Int = WidgetSnapshotPolicy.count(block?.optInt("taken"))
    fun waiting(block: JSONObject?): Int = WidgetSnapshotPolicy.count(block?.optInt("waiting"))
    fun missed(block: JSONObject?): Int = WidgetSnapshotPolicy.count(block?.optInt("missed"))

    fun upcoming(block: JSONObject?): List<Upcoming> {
        val array = block?.optJSONArray("upcoming") ?: return emptyList()
        val out = mutableListOf<Upcoming>()
        for (index in 0 until array.length()) {
            val item = array.optJSONObject(index) ?: continue
            out.add(Upcoming(item.optLong("atMs"), item.optString("time"), item.optString("name")))
        }
        return out
    }
}
