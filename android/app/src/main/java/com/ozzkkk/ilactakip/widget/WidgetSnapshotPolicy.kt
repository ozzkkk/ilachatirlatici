package com.ozzkkk.ilactakip.widget

/**
 * Widget özet kaydının saf karar mantığı (JSON/Android bağımlılığı yok; JVM birim testleriyle
 * doğrulanır). WebView (app.js), uygulamadaki Bugün kartıyla aynı hesabı yapıp sayıları ve
 * bugünkü bekleyen dozları gönderir; bu sınıf yalnızca widget tarafındaki kuralları uygular.
 */
object WidgetSnapshotPolicy {

    /** Şema 2: sayılar (taken/waiting/missed), sıradaki dozlar (upcoming). Eski şemalar okunmaz. */
    const val SCHEMA_VERSION = 2

    fun hasCurrentSchema(schema: Int?): Boolean = schema == SCHEMA_VERSION

    /** Gizlilik anahtarı yoksa veya boolean değilse gizlilik AÇIK kabul edilir. */
    fun privacyOf(privacyKey: Boolean?): Boolean = privacyKey ?: true

    /** Sayılar negatif olamaz; eksikse 0. */
    fun count(value: Int?): Int = (value ?: 0).coerceAtLeast(0)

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
}
