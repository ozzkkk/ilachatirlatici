package com.ozzkkk.ilactakip.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import com.ozzkkk.ilactakip.MainActivity
import com.ozzkkk.ilactakip.R

/**
 * Android ana ekran widget sağlayıcısı.
 * Uygulama kapalıyken de WidgetDataStore'dan son senkronize edilen gerçek özeti okur.
 * Henüz senkronize edilmiş veri yoksa sahte veri göstermez; boş durum mesajı yazar.
 */
class MedicineWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (appWidgetId in appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId)
        }
    }

    private fun updateWidget(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int
    ) {
        val views = RemoteViews(context.packageName, R.layout.widget_medicine_summary)
        val snapshot = WidgetDataStore.read(context)
        val medicines = WidgetDataStore.medicines(snapshot)
        val todayItems = WidgetDataStore.todayItems(snapshot)

        if (snapshot == null || (medicines.length() == 0 && todayItems.length() == 0)) {
            views.setTextViewText(R.id.widgetSubtitle, "Kayıtlı veri yok — uygulamayı açın")
            views.setTextViewText(R.id.widgetBody, "")
        } else {
            val subtitle = "İlaç: ${medicines.length()} · Bugün: ${todayItems.length()}"
            views.setTextViewText(R.id.widgetSubtitle, subtitle)

            val source = if (todayItems.length() > 0) todayItems else medicines
            val lines = mutableListOf<String>()
            val limit = minOf(source.length(), 3)
            for (index in 0 until limit) {
                val item = source.optJSONObject(index) ?: continue
                val name = item.optString("name", "").trim()
                if (name.isEmpty()) continue
                val stock = item.optString("stockLabel", "").trim()
                lines.add(if (stock.isNotEmpty()) "• $name ($stock)" else "• $name")
            }
            views.setTextViewText(R.id.widgetBody, lines.joinToString("\n"))
        }

        val launchIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            context,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        views.setOnClickPendingIntent(R.id.widgetRoot, pendingIntent)

        appWidgetManager.updateAppWidget(appWidgetId, views)
    }
}
