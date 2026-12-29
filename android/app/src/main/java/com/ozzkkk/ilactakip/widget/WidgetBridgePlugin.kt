package com.ozzkkk.ilactakip.widget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Intent
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import org.json.JSONObject

/**
 * WebView (app.js) ile Android ana ekran widget'ı arasındaki tek yönlü veri köprüsü.
 * Sayılar ve bugünkü bekleyen dozlar WidgetDataStore'a (SharedPreferences) yazılır ve
 * widget'a APPWIDGET_UPDATE yayını gönderilir.
 */
@CapacitorPlugin(name = "WidgetBridge")
class WidgetBridgePlugin : Plugin() {

    @PluginMethod
    fun sync(call: PluginCall) {
        // Gizlilik ve şema kontrolü WidgetDataStore.sanitize içinde zorlanır (tek nokta):
        // açıksa doz adları diske yazılmaz, eksik gizlilik anahtarı güvenli tarafta (açık) sayılır.
        val upcoming = call.getArray("upcoming") ?: JSONArray()
        val snapshot = JSONObject().apply {
            put("schema", WidgetSnapshotPolicy.SCHEMA_VERSION)
            put("privacy", call.getBoolean("privacy") ?: true)
            put("taken", call.getInt("taken") ?: 0)
            put("waiting", call.getInt("waiting") ?: 0)
            put("missed", call.getInt("missed") ?: 0)
            put("upcoming", upcoming)
            put("updatedAt", call.getLong("updatedAt") ?: System.currentTimeMillis())
        }

        val ok = WidgetDataStore.write(context, snapshot)
        if (!ok) {
            call.reject("Widget verisi kaydedilemedi.")
            return
        }

        notifyWidgets()
        call.resolve(JSObject().apply {
            put("saved", true)
            put("waiting", WidgetDataStore.waiting(WidgetDataStore.read(context)))
        })
    }

    @PluginMethod
    fun clear(call: PluginCall) {
        WidgetDataStore.clear(context)
        notifyWidgets()
        call.resolve(JSObject().apply { put("cleared", true) })
    }

    private fun notifyWidgets() {
        val manager = AppWidgetManager.getInstance(context)
        val component = ComponentName(context, MedicineWidgetProvider::class.java)
        val ids = manager.getAppWidgetIds(component)
        if (ids.isEmpty()) return
        val intent = Intent(context, MedicineWidgetProvider::class.java).apply {
            action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
            putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
        }
        context.sendBroadcast(intent)
    }
}
