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
 * Gizlilik (notificationPrivacy) açıkken ilaç adı ve stok hiçbir bölümde gösterilmez; yalnızca sayılar.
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
        val privacy = WidgetDataStore.isPrivate(snapshot)
        val medicineCount = WidgetDataStore.medicineCount(snapshot)
        val todayCount = WidgetDataStore.todayCount(snapshot)

        if (snapshot == null || (medicineCount == 0 && todayCount == 0)) {
            views.setTextViewText(R.id.widgetSubtitle, "Kayıtlı veri yok — uygulamayı açın")
            views.setViewVisibility(R.id.widgetTodayTitle, View.GONE)
            views.setViewVisibility(R.id.widgetTodayBody, View.GONE)
            views.setViewVisibility(R.id.widgetMedsTitle, View.GONE)
            views.setViewVisibility(R.id.widgetBody, View.GONE)
        } else {
            views.setTextViewText(R.id.widgetSubtitle, "İlaç: $medicineCount · Bugün: $todayCount")

            // Bölüm 1: Bugünkü ilaçlar (gizlilikte yalnızca sayı)
            views.setViewVisibility(R.id.widgetTodayTitle, View.VISIBLE)
            views.setViewVisibility(R.id.widgetTodayBody, View.VISIBLE)
            val todayText = when {
                privacy && todayCount > 0 -> "$todayCount ilaç planlandı · adlar gizli"
                privacy -> "Bugün planlı ilaç yok"
                todayCount > 0 -> formatLines(WidgetDataStore.todayItems(snapshot), includeStock = false)
                else -> "Bugün planlı ilaç yok"
            }
            views.setTextViewText(R.id.widgetTodayBody, todayText)

            // Bölüm 2: Kayıtlı ilaçlar (gizlilikte yalnızca sayı, stok yok)
            if (medicineCount > 0) {
                views.setViewVisibility(R.id.widgetMedsTitle, View.VISIBLE)
                views.setViewVisibility(R.id.widgetBody, View.VISIBLE)
                val medsText = if (privacy) {
                    "$medicineCount ilaç kayıtlı · adlar gizli"
                } else {
                    formatLines(WidgetDataStore.medicines(snapshot), includeStock = true)
                }
                views.setTextViewText(R.id.widgetBody, medsText)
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
