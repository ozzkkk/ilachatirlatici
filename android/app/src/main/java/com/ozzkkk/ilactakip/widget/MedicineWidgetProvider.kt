package com.ozzkkk.ilactakip.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import com.ozzkkk.ilactakip.MainActivity
import com.ozzkkk.ilactakip.R

/**
 * Android ana ekran widget sağlayıcısı (Bugün özeti).
 * Üstte başlık, ortada sıradaki ilaç (saat + ad), altta Alındı / Bekliyor / Alınmadı sayı kartları.
 * Sayılar ve sıradaki doz uygulamanın Bugün kartıyla aynı hesaptan gelir (WidgetBridge).
 * Sıradaki doz, saati henüz gelmemiş en erken dozdur; saati gelince widget kendini yeniler.
 * Gizlilik açıkken ilaç adı gösterilmez. Veri yoksa boş durum mesajı gösterilir.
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

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle
    ) {
        // Boyut değişince içerik önceliği (küçük boyutta ilaç adı gizlenir) yeniden uygulanır.
        updateWidget(context, appWidgetManager, appWidgetId)
    }

    private fun updateWidget(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int
    ) {
        val views = RemoteViews(context.packageName, R.layout.widget_medicine_summary)
        val snapshot = WidgetDataStore.read(context)
        val nowMs = System.currentTimeMillis()

        if (snapshot == null) {
            views.setViewVisibility(R.id.widgetSubtitle, View.VISIBLE)
            views.setTextViewText(R.id.widgetSubtitle, "Kayıtlı veri yok — uygulamayı açın")
            views.setViewVisibility(R.id.widgetNextCard, View.GONE)
            views.setViewVisibility(R.id.widgetCards, View.GONE)
        } else {
            views.setViewVisibility(R.id.widgetSubtitle, View.GONE)
            views.setViewVisibility(R.id.widgetNextCard, View.VISIBLE)
            views.setViewVisibility(R.id.widgetCards, View.VISIBLE)

            val privacy = WidgetDataStore.isPrivate(snapshot)
            val taken = WidgetDataStore.taken(snapshot)
            val waiting = WidgetDataStore.waiting(snapshot)
            val missed = WidgetDataStore.missed(snapshot)
            val upcoming = WidgetDataStore.upcoming(snapshot)

            // Sıradaki doz: saati henüz gelmemiş en erken bekleyen doz.
            val nextIndex = WidgetSnapshotPolicy.nextIndex(upcoming.map { it.atMs }, nowMs)
            val next = if (nextIndex >= 0) upcoming[nextIndex] else null

            // Küçük boyutta öncelik: saat ve kartlar kalır, ilaç adı gizlenir.
            val compact = isCompact(appWidgetManager, appWidgetId)

            if (next != null) {
                views.setTextViewText(R.id.widgetNextLabel, "SIRADAKİ İLAÇ")
                views.setTextViewTextSize(R.id.widgetNextTime, TypedValue.COMPLEX_UNIT_SP, 26f)
                views.setTextViewText(R.id.widgetNextTime, next.time)
                views.setViewVisibility(R.id.widgetNextName, if (compact) View.GONE else View.VISIBLE)
                val nameText = when {
                    privacy -> "Adı gizli"
                    next.name.isNotBlank() -> next.name
                    else -> "İlaç"
                }
                views.setTextViewText(R.id.widgetNextName, nameText)
            } else {
                // Bugün için sıradaki ilaç yok: boş durum mesajı.
                val hasAnyDose = taken + waiting + missed > 0
                views.setViewVisibility(R.id.widgetNextName, View.GONE)
                views.setTextViewText(R.id.widgetNextLabel, "BUGÜN")
                views.setTextViewTextSize(R.id.widgetNextTime, TypedValue.COMPLEX_UNIT_SP, 17f)
                views.setTextViewText(
                    R.id.widgetNextTime,
                    if (hasAnyDose) "Bugünlük tamam" else "Bugün planlı ilaç yok"
                )
            }

            views.setTextViewText(R.id.widgetTakenCount, taken.toString())
            views.setTextViewText(R.id.widgetWaitingCount, waiting.toString())
            views.setTextViewText(R.id.widgetMissedCount, missed.toString())

            // Sıradaki dozun saati geldiğinde widget'ı yenile (geçmiş doz sıradaki görünmesin).
            if (next != null) scheduleRefresh(context, next.atMs + REFRESH_DELAY_MS)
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

    /** Launcher'ın bildirdiği en küçük yükseklik (dp) kompakt eşiğin altındaysa true. */
    private fun isCompact(appWidgetManager: AppWidgetManager, appWidgetId: Int): Boolean {
        val options = appWidgetManager.getAppWidgetOptions(appWidgetId)
        val minHeight = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0)
        return minHeight in 1 until COMPACT_HEIGHT_DP
    }

    /** Sıradaki dozun saati geldiğinde widget'ı yenilemek için hafif (izin gerektirmeyen) alarm. */
    private fun scheduleRefresh(context: Context, atMs: Long) {
        val alarm = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val manager = AppWidgetManager.getInstance(context)
        val ids = manager.getAppWidgetIds(ComponentName(context, MedicineWidgetProvider::class.java))
        if (ids.isEmpty()) return
        val intent = Intent(context, MedicineWidgetProvider::class.java).apply {
            action = AppWidgetManager.ACTION_APPWIDGET_UPDATE
            putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
        }
        val pending = PendingIntent.getBroadcast(
            context,
            REFRESH_REQUEST_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        alarm.set(AlarmManager.RTC, atMs, pending)
    }

    companion object {
        private const val REFRESH_REQUEST_CODE = 4117
        private const val REFRESH_DELAY_MS = 1000L
        private const val COMPACT_HEIGHT_DP = 150
    }
}
