package com.ozzkkk.ilactakip.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.view.View
import android.widget.RemoteViews
import com.ozzkkk.ilactakip.MainActivity
import com.ozzkkk.ilactakip.R
import org.json.JSONArray

/**
 * Android ana ekran widget sağlayıcısı.
 * Uygulama kapalıyken de WidgetDataStore'dan son senkronize edilen gerçek özeti okur.
 * Bugünkü ilaçlar ve kayıtlı ilaçlar iki ayrı bölümde birlikte gösterilir.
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

    private fun formatLines(array: JSONArray, includeStock: Boolean, maxLines: Int = 3): String {
        val lines = mutableListOf<String>()
        val limit = minOf(array.length(), maxLines)
        for (index in 0 until limit) {
            val item = array.optJSONObject(index) ?: continue
            val name = item.optString("name", "").trim()
            if (name.isEmpty()) continue
            val stock = item.optString("stockLabel", "").trim()
            lines.add(if (includeStock && stock.isNotEmpty()) "• $name ($stock)" else "• $name")
        }
        return lines.joinToString("\n")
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
            views.setViewVisibility(R.id.widgetTodayTitle, View.GONE)
            views.setViewVisibility(R.id.widgetTodayBody, View.GONE)
            views.setViewVisibility(R.id.widgetMedsTitle, View.GONE)
            views.setViewVisibility(R.id.widgetBody, View.GONE)
        } else {
            val subtitle = "İlaç: ${medicines.length()} · Bugün: ${todayItems.length()}"
            views.setTextViewText(R.id.widgetSubtitle, subtitle)

            // Bölüm 1: Bugünkü ilaçlar ve saatleri
            if (todayItems.length() > 0) {
                views.setViewVisibility(R.id.widgetTodayTitle, View.VISIBLE)
                views.setViewVisibility(R.id.widgetTodayBody, View.VISIBLE)
                views.setTextViewText(R.id.widgetTodayBody, formatLines(todayItems, includeStock = false))
            } else {
                views.setViewVisibility(R.id.widgetTodayTitle, View.VISIBLE)
                views.setViewVisibility(R.id.widgetTodayBody, View.VISIBLE)
                views.setTextViewText(R.id.widgetTodayBody, "Bugün planlı ilaç yok")
            }

            // Bölüm 2: Kayıtlı ilaçlar ve kalan miktarları
            if (medicines.length() > 0) {
                views.setViewVisibility(R.id.widgetMedsTitle, View.VISIBLE)
                views.setViewVisibility(R.id.widgetBody, View.VISIBLE)
                views.setTextViewText(R.id.widgetBody, formatLines(medicines, includeStock = true))
            } else {
                views.setViewVisibility(R.id.widgetMedsTitle, View.GONE)
                views.setViewVisibility(R.id.widgetBody, View.GONE)
            }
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
