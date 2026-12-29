package com.ozzkkk.ilactakip.widget

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Ana ekran widget'ının uygulama kapalıyken de okuyabildiği kalıcı özet deposu.
 * WebView tarafındaki ilaç kayıtlarını değiştirmez; yalnızca son senkronize edilen
 * salt okunur özet görüntüsünü SharedPreferences'ta tutar.
 *
 * Gizlilik: okuma ve yazmada her kayıt WidgetSnapshotPolicy ile normalize edilir. Gizlilik
 * açıksa ilaç adı/stok/kimlik içeren diziler kalıcı depodan silinir; eski (önceki sürüm)
 * kayıtlar da bu yolla temizlenip aynı anahtara geri yazılır.
 */
object WidgetDataStore {
    private const val PREFS = "ilac_widget_prefs"
    private const val KEY_SNAPSHOT = "snapshot"

    @Synchronized
    fun write(context: Context, snapshot: JSONObject): Boolean {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return prefs.edit().putString(KEY_SNAPSHOT, sanitize(snapshot).toString()).commit()
    }

    /**
     * Son kaydı okur. Kayıt gizlilik kurallarına uymuyorsa (eski sürüm, eksik "privacy" veya
     * açık gizlilikte kalan ilaç dizileri) temizlenmiş hali kalıcı depoya geri yazılır.
     * Yazma başarısız olursa hassas kayıt silinir; bozuk JSON da silinir.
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
        val sanitized = sanitize(parsed)
        val sanitizedRaw = sanitized.toString()
        if (sanitizedRaw != raw) {
            val saved = prefs.edit().putString(KEY_SNAPSHOT, sanitizedRaw).commit()
            if (!saved) prefs.edit().remove(KEY_SNAPSHOT).commit()
        }
        return sanitized
    }

    @Synchronized
    fun clear(context: Context): Boolean {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return prefs.edit().remove(KEY_SNAPSHOT).commit()
    }

    /**
     * Ham kaydı yalnızca izinli alanlarla yeniden kurar. Eski dizilerin sayısı, temizlemeden
     * önce hesaplanıp özet sayılara aktarılır. Gizlilik açıksa diziler boş yazılır.
     * Aynı girdiyle tekrar çağrılınca çıktı değişmez (idempotent).
     */
    internal fun sanitize(snapshot: JSONObject): JSONObject {
        val medicines = snapshot.optJSONArray("medicines") ?: JSONArray()
        val todayItems = snapshot.optJSONArray("todayItems") ?: JSONArray()
        val plan = WidgetSnapshotPolicy.normalize(
            WidgetSnapshotPolicy.Input(
                privacyKey = snapshot.opt("privacy") as? Boolean,
                medicineCountKey = (snapshot.opt("medicineCount") as? Number)?.toInt(),
                todayCountKey = (snapshot.opt("todayCount") as? Number)?.toInt(),
                medicineListLength = medicines.length(),
                todayListLength = todayItems.length()
            )
        )
        return JSONObject().apply {
            put("privacy", plan.privacy)
            put("medicineCount", plan.medicineCount)
            put("todayCount", plan.todayCount)
            put("updatedAt", snapshot.optLong("updatedAt", 0L))
            put("medicines", if (plan.keepLists) medicines else JSONArray())
            put("todayItems", if (plan.keepLists) todayItems else JSONArray())
        }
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
