package com.ozzkkk.ilactakip.widget

/**
 * Widget kayıtlarının gizlilik normalizasyonu için saf karar mantığı (JSON/Android bağımlılığı yok;
 * JVM birim testleriyle doğrulanır). WidgetDataStore, okunan ham JSON'dan bu girdileri çıkarır
 * ve sonucu uygular.
 *
 * Kurallar:
 * - "privacy" anahtarı yoksa (eski sürüm kaydı) veya boolean değilse gizlilik AÇIK kabul edilir.
 * - Sayılar: mevcut "medicineCount"/"todayCount" anahtarları korunur; yoksa eski dizilerin
 *   uzunluğundan hesaplanır. Böylece temizlemeden sonra özet sayılar değişmez.
 * - Gizlilik açıkken ilaç dizileri (ad, stok, kimlik) saklanmaz.
 */
object WidgetSnapshotPolicy {

    data class Input(
        /** "privacy" anahtarının boolean değeri; anahtar yoksa veya boolean değilse null. */
        val privacyKey: Boolean?,
        /** "medicineCount" anahtarı; yoksa null. */
        val medicineCountKey: Int?,
        /** "todayCount" anahtarı; yoksa null. */
        val todayCountKey: Int?,
        /** Eski "medicines" dizisinin uzunluğu (sayı kaynağı yalnız anahtar yoksa kullanılır). */
        val medicineListLength: Int,
        /** Eski "todayItems" dizisinin uzunluğu (sayı kaynağı yalnız anahtar yoksa kullanılır). */
        val todayListLength: Int
    )

    data class Result(val privacy: Boolean, val medicineCount: Int, val todayCount: Int) {
        /** Gizlilik kapalıyken ilaç dizileri (ad ve stok) olduğu gibi korunur. */
        val keepLists: Boolean get() = !privacy
    }

    fun normalize(input: Input): Result {
        val privacy = input.privacyKey ?: true
        return Result(
            privacy = privacy,
            medicineCount = (input.medicineCountKey ?: input.medicineListLength).coerceAtLeast(0),
            todayCount = (input.todayCountKey ?: input.todayListLength).coerceAtLeast(0)
        )
    }
}
