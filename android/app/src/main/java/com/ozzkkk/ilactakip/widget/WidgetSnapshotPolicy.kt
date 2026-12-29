package com.ozzkkk.ilactakip.widget

import java.util.Calendar
import java.util.TimeZone

/**
 * Widget özet kaydının saf karar mantığı (JSON/Android bağımlılığı yok; JVM birim testleriyle
 * doğrulanır). WebView (app.js), uygulamadaki Bugün kartıyla aynı hesabı yapıp her gün için
 * sayıları ve bekleyen dozları gönderir; bu sınıf yalnızca widget tarafındaki kuralları uygular:
 * bugünün günü seçimi, sıradaki doz ve bir sonraki yenileme zamanı.
 */
object WidgetSnapshotPolicy {

    /**
     * Şema 3: gün blokları (days). Her blok kendi gün anahtarını (yyyy-MM-dd, cihaz saati) taşır.
     * Eski şemalar okunmaz.
     */
    const val SCHEMA_VERSION = 3

    /** Gün bloğu sayısı: bugün + sonraki günler (uygulama açılmasa da gün değişiminde veri hazır). */
    const val MAX_DAYS = 7

    /** Yenileme alarmı gece yarısından bir dakika sonra kurulur (gün kesinlikle değişmiş olsun). */
    const val MIDNIGHT_DELAY_MS = 60_000L

    /** Sıradaki doz saatinden hemen sonra yenileme (saat tam geçsin). */
    const val DOSE_DELAY_MS = 1_000L

    private val DAY_KEY = Regex("^\\d{4}-\\d{2}-\\d{2}$")

    fun hasCurrentSchema(schema: Int?): Boolean = schema == SCHEMA_VERSION

    /** Gizlilik anahtarı yoksa veya boolean değilse gizlilik AÇIK kabul edilir. */
    fun privacyOf(privacyKey: Boolean?): Boolean = privacyKey ?: true

    /** Sayılar negatif olamaz; eksikse 0. */
    fun count(value: Int?): Int = (value ?: 0).coerceAtLeast(0)

    fun isValidDayKey(key: String?): Boolean = key != null && DAY_KEY.matches(key)

    /** Verilen anın cihaz saatine göre gün anahtarı (yyyy-MM-dd). JS dateKeyFrom ile aynı biçim. */
    fun dayKeyOf(epochMs: Long, zone: TimeZone): String {
        val cal = Calendar.getInstance(zone).apply { timeInMillis = epochMs }
        return String.format(
            "%04d-%02d-%02d",
            cal.get(Calendar.YEAR),
            cal.get(Calendar.MONTH) + 1,
            cal.get(Calendar.DAY_OF_MONTH)
        )
    }

    /** Gün anahtarının listedeki dizini; yoksa -1. */
    fun dayIndex(keys: List<String>, todayKey: String): Int = keys.indexOf(todayKey)

    /**
     * Sıradaki dozun dizinini döndürür: saati henüz GELMEMİŞ (atMs > nowMs) en erken doz.
     * Geçmiş saatli veya tam şimdi olan dozlar sıradaki sayılmaz. Yoksa -1.
     */
    fun nextIndex(atMs: List<Long>, nowMs: Long): Int {
        var best = -1
        for (index in atMs.indices) {
            val at = atMs[index]
            if (at <= nowMs) continue
            if (best == -1 || at < atMs[best]) best = index
        }
        return best
    }

    /** Verilen anın ertesi gününün yerel gece yarısı + [MIDNIGHT_DELAY_MS]. */
    fun nextMidnightMs(nowMs: Long, zone: TimeZone): Long {
        val cal = Calendar.getInstance(zone).apply {
            timeInMillis = nowMs
            add(Calendar.DAY_OF_MONTH, 1)
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        return cal.timeInMillis + MIDNIGHT_DELAY_MS
    }

    /**
     * Tek bir yenileme alarmı için zaman: sıradaki doz (varsa) ile ertesi gece yarısından
     * hangisi önce geliyorsa o. İki alarm ayrı kurulmaz; böylece birbirinin yerini almazlar.
     */
    fun nextRefreshMs(nowMs: Long, nextDoseAtMs: Long?, zone: TimeZone): Long {
        val midnight = nextMidnightMs(nowMs, zone)
        if (nextDoseAtMs == null) return midnight
        val dose = nextDoseAtMs + DOSE_DELAY_MS
        return if (dose < midnight) dose else midnight
    }
}
