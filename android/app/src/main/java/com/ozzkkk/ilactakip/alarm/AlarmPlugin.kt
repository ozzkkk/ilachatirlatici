package com.ozzkkk.ilactakip.alarm

import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Web katmanı ile tam ekran alarm arasındaki köprü.
 * schedule / cancel / cancelAll / consumeActions / canScheduleExact / reschedule.
 */
@CapacitorPlugin(name = "FullScreenAlarm")
class AlarmPlugin : Plugin() {

    override fun load() {
        AlarmService.createChannel(context)
    }

    @PluginMethod
    fun schedule(call: PluginCall) {
        val items: JSArray = call.getArray("alarms") ?: JSArray()
        var count = 0
        try {
            for (index in 0 until items.length()) {
                val item = items.getJSONObject(index) ?: continue
                val id = item.optString("id")
                val at = item.optLong("at", 0L)
                if (id.isBlank() || at <= 0L) continue
                AlarmScheduler.schedule(
                    context,
                    id,
                    at,
                    item.optString("title", "İlaç zamanı"),
                    item.optString("body", ""),
                    item.optBoolean("sound", true),
                    item.optBoolean("vibrate", true),
                    item.optInt("snooze", 0),
                    item.optString("doneLabel", "Tamam")
                )
                count++
            }
            call.resolve(JSObject().put("count", count))
        } catch (error: Exception) {
            call.reject("Alarm planlanamadı: " + error.message, error)
        }
    }

    @PluginMethod
    fun cancel(call: PluginCall) {
        val id = call.getString("id") ?: ""
        if (id.isBlank()) {
            call.reject("Alarm kimliği gerekli.")
            return
        }
        AlarmScheduler.cancel(context, id)
        call.resolve()
    }

    @PluginMethod
    fun cancelAll(call: PluginCall) {
        AlarmScheduler.cancelAll(context)
        call.resolve()
    }

    @PluginMethod
    fun reschedule(call: PluginCall) {
        AlarmScheduler.rescheduleAll(context)
        call.resolve()
    }

    @PluginMethod
    fun canScheduleExact(call: PluginCall) {
        call.resolve(JSObject().put("exact", AlarmScheduler.canScheduleExact(context)))
    }

    @PluginMethod
    fun consumeActions(call: PluginCall) {
        val result = JSObject()
        result.put("actions", AlarmActions.consume(context))
        call.resolve(result)
    }
}
