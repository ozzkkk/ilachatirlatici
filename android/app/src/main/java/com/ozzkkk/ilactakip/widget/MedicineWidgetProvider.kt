package com.ozzkkk.ilactakip.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import com.ozzkkk.ilactakip.MainActivity
import com.ozzkkk.ilactakip.R
import java.util.TimeZone

/**
 * Android ana ekran widget sağlayıcısı (Bugün özeti).
 * Üstte başlık, ortada sıradaki ilaç (saat + ad), altta Alındı / Bekliyor / Alınmadı sayı kartları.
 * Sayılar ve sıradaki doz uygulamanın Bugün kartıyla aynı hesaptan gelir (WidgetBridge).
 * Sıradaki doz, saati henüz gelmemiş en erken dozdur; saati gelince widget kendini yeniler.
 * Gizlilik açıkken ilaç adı gösterilmez. Veri yoksa boş durum mesajı gösterilir.
 *
 * Yeniden boyutlandırma (Issue #120): Samsung One UI'da tutamaçlar görünüyor ama widget
 * boyutlanmıyordu. İki neden vardı: provider XML'inde minResizeWidth/minResizeHeight yoktu
 * (Android bu durumda minWidth/minHeight'ı mutlak alt sınır sayar) ve bu sınıf boyut değişiminde
 * yalnızca veriyi yeniden yazıyordu. Artık [onAppWidgetOptionsChanged] gerçekten uyarlar:
 * yükseklik bandına göre yazı boyutları ve kenar boşluğu değişir, kısa boyutta ilaç adı gizlenir.
 * Alındı / Bekliyor / Alınmadı kartları her boyutta tek satırda kalır; bunun okunabilirliği
 * yatay alt sınırla (WidgetSizePolicy.MIN_RESIZE_WIDTH_DP) garanti edilir.
 *
 * Boyut kaynağı: Android 12+ için `OPTION_APPWIDGET_SIZES` (gerçek boyut listesi), altında
 * `OPTION_APPWIDGET_MIN/MAX_*` ekstraları kullanılır; etiket yazı boyutu kart genişliğine ve
 * sistem yazı ölçeğine göre sınırlanır, böylece hiçbir genişlikte metin kırpılmaz.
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
        scheduleNextRefresh(context)
    }

    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle
    ) {
        // Boyut değişti: yazı boyutları ve kenar boşluğu yeni alana göre uygulanır.
        updateWidget(context, appWidgetManager, appWidgetId)
    }

    private fun updateWidget(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int
    ) {
        val views = RemoteViews(context.packageName, R.layout.widget_medicine_summary)
        val plan = planFor(context, appWidgetManager, appWidgetId)
        applyPlan(context, views, plan)

        val snapshot = WidgetDataStore.read(context)
        val nowMs = System.currentTimeMillis()

        // Bugünün gün bloğu yoksa (eski günün verisi) hiçbir sayı gösterilmez.
        val block = WidgetDataStore.todayBlock(snapshot, nowMs)

        if (snapshot == null || block == null) {
            views.setViewVisibility(R.id.widgetSubtitle, View.VISIBLE)
            views.setTextViewTextSize(
                R.id.widgetSubtitle,
                TypedValue.COMPLEX_UNIT_SP,
                plan.labelSp + 1f
            )
            views.setTextViewText(
                R.id.widgetSubtitle,
                if (snapshot == null) "Kayıtlı veri yok — uygulamayı açın"
                else "Bugünün verisi henüz yok — uygulamayı açın"
            )
            views.setViewVisibility(R.id.widgetNextCard, View.GONE)
            views.setViewVisibility(R.id.widgetCards, View.GONE)
        } else {
            views.setViewVisibility(R.id.widgetSubtitle, View.GONE)
            views.setViewVisibility(R.id.widgetNextCard, View.VISIBLE)
            views.setViewVisibility(R.id.widgetCards, View.VISIBLE)

            val privacy = WidgetDataStore.isPrivate(snapshot)
            val taken = WidgetDataStore.taken(block)
            val waiting = WidgetDataStore.waiting(block)
            val missed = WidgetDataStore.missed(block)
            val upcoming = WidgetDataStore.upcoming(block)

            // Sıradaki doz: saati henüz gelmemiş en erken bekleyen doz.
            val nextIndex = WidgetSnapshotPolicy.nextIndex(upcoming.map { it.atMs }, nowMs)
            val next = if (nextIndex >= 0) upcoming[nextIndex] else null

            if (next != null) {
                views.setTextViewText(R.id.widgetNextLabel, "SIRADAKİ İLAÇ")
                views.setTextViewTextSize(
                    R.id.widgetNextTime,
                    TypedValue.COMPLEX_UNIT_SP,
                    plan.timeSp
                )
                views.setTextViewText(R.id.widgetNextTime, next.time)
                views.setViewVisibility(
                    R.id.widgetNextName,
                    if (plan.showName) View.VISIBLE else View.GONE
                )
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
                views.setTextViewTextSize(
                    R.id.widgetNextTime,
                    TypedValue.COMPLEX_UNIT_SP,
                    plan.numberSp
                )
                views.setTextViewText(
                    R.id.widgetNextTime,
                    if (hasAnyDose) "Bugünlük tamam" else "Bugün planlı ilaç yok"
                )
            }

            views.setTextViewText(R.id.widgetTakenCount, taken.toString())
            views.setTextViewText(R.id.widgetWaitingCount, waiting.toString())
            views.setTextViewText(R.id.widgetMissedCount, missed.toString())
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

    /** Launcher'ın bildirdiği boyuttan uygulanacak planı üretir. */
    private fun planFor(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int
    ): WidgetSizePolicy.Plan {
        val options = appWidgetManager.getAppWidgetOptions(appWidgetId)
        val (width, height) = WidgetSizePolicy.sizeFromCandidates(
            candidates = optionSizes(options),
            minWidthDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0),
            minHeightDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0),
            maxWidthDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, 0),
            maxHeightDp = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0)
        )
        // Etiketler sistem yazı ölçeği büyükse taşmasın diye boyut burada sınırlanır.
        return WidgetSizePolicy.plan(width, height, context.resources.configuration.fontScale)
    }

    /**
     * Android 12+ `OPTION_APPWIDGET_SIZES` listesi: launcher'ın bildirdiği olası boyutlar (dp).
     * Android rehberi bu listeyi MIN/MAX ekstralarına tercih etmeyi önerir ("her durumda
     * çalışmaz"). Liste yoksa (API 30 ve altı, ya da launcher göndermiyorsa) boş döner ve
     * [WidgetSizePolicy.sizeFromCandidates] MIN/MAX alt sınırını kullanır.
     * `targetCellWidth/targetCellHeight` burada KULLANILMAZ: onlar yalnızca launcher'ın
     * yerleşim ipucudur, çalışma anındaki piksel boyutunu göstermez.
     */
    @Suppress("DEPRECATION")
    private fun optionSizes(options: Bundle): List<Pair<Int, Int>> {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return emptyList()
        val sizes = options.getParcelableArrayList<SizeF>(
            AppWidgetManager.OPTION_APPWIDGET_SIZES
        ) ?: return emptyList()
        return sizes.mapNotNull { size ->
            val width = size.width.toInt()
            val height = size.height.toInt()
            if (width > 0 && height > 0) width to height else null
        }
    }

    /**
     * Boyuta göre yazı boyutları, kenar boşlukları ve başlık/ilaç adı görünürlüğü.
     * Dikey boşluklar küçük ve sınırlıdır: artan yükseklik boşluk yerine kartlara gider
     * (düzende kart satırı `layout_weight=1`), böylece üstte/altta ölü yeşil alan kalmaz.
     */
    private fun applyPlan(
        context: Context,
        views: RemoteViews,
        plan: WidgetSizePolicy.Plan
    ) {
        val density = context.resources.displayMetrics.density
        val padH = (plan.horizontalPaddingDp * density + 0.5f).toInt()
        val padV = (plan.rootVerticalPaddingDp * density + 0.5f).toInt()
        views.setViewPadding(R.id.widgetRoot, padH, padV, padH, padV)
        val nextPadV = (plan.nextCardPaddingDp * density + 0.5f).toInt()
        views.setViewPadding(R.id.widgetNextCard, padH, nextPadV, padH, nextPadV)
        views.setViewVisibility(
            R.id.widgetTitle,
            if (plan.showTitle) View.VISIBLE else View.GONE
        )
        views.setTextViewTextSize(R.id.widgetTitle, TypedValue.COMPLEX_UNIT_SP, plan.titleSp)
        views.setTextViewTextSize(
            R.id.widgetNextLabel,
            TypedValue.COMPLEX_UNIT_SP,
            plan.nextLabelSp
        )
        views.setTextViewTextSize(R.id.widgetNextTime, TypedValue.COMPLEX_UNIT_SP, plan.timeSp)
        views.setTextViewTextSize(
            R.id.widgetNextName,
            TypedValue.COMPLEX_UNIT_SP,
            plan.labelSp + 2f
        )
        for (id in CARD_COUNT_IDS) {
            views.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_SP, plan.numberSp)
        }
        for (id in CARD_LABEL_IDS) {
            views.setTextViewTextSize(id, TypedValue.COMPLEX_UNIT_SP, plan.labelSp)
        }
    }

    /**
     * Tek yenileme alarmı: sıradaki dozun saati ile ertesi gece yarısından hangisi önceyse
     * o an kurulur. Doz ve gün değişimi ayrı alarm olmadığı için birbirinin yerini almaz.
     * Gün değişiminde widget, uygulama açık olmasa da bugünün gün bloğuna geçer.
     * İzin gerektirmez; Doze'da da çalışması için setAndAllowWhileIdle kullanılır.
     */
    private fun scheduleNextRefresh(context: Context) {
        val alarm = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val manager = AppWidgetManager.getInstance(context)
        val ids = manager.getAppWidgetIds(ComponentName(context, MedicineWidgetProvider::class.java))
        if (ids.isEmpty()) return
        val snapshot = WidgetDataStore.read(context) ?: return
        val nowMs = System.currentTimeMillis()
        val zone = TimeZone.getDefault()
        val upcoming = WidgetDataStore.upcoming(WidgetDataStore.todayBlock(snapshot, nowMs, zone))
        val nextIndex = WidgetSnapshotPolicy.nextIndex(upcoming.map { it.atMs }, nowMs)
        val nextDoseAt = if (nextIndex >= 0) upcoming[nextIndex].atMs else null
        val atMs = WidgetSnapshotPolicy.nextRefreshMs(nowMs, nextDoseAt, zone)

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
        alarm.setAndAllowWhileIdle(AlarmManager.RTC, atMs, pending)
    }

    companion object {
        private const val REFRESH_REQUEST_CODE = 4117

        /** Kart sayıları (Alındı / Bekliyor / Alınmadı). */
        private val CARD_COUNT_IDS = intArrayOf(
            R.id.widgetTakenCount,
            R.id.widgetWaitingCount,
            R.id.widgetMissedCount
        )

        /** Kart etiketleri (ALINDI / BEKLİYOR / ALINMADI). */
        private val CARD_LABEL_IDS = intArrayOf(
            R.id.widgetTakenLabel,
            R.id.widgetWaitingLabel,
            R.id.widgetMissedLabel
        )
    }
}
