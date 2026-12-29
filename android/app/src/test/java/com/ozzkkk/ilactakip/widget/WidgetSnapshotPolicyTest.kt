package com.ozzkkk.ilactakip.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Widget özetinin saf kuralları: gizlilik varsayılanı, sayı sınırlaması, sıradaki doz seçimi.
 * JSON/Android bağımlılığı olmadığı için JVM birim testleriyle doğrulanır.
 */
class WidgetSnapshotPolicyTest {

    @Test
    fun privacyDefaultsToOnWhenKeyMissingOrNotBoolean() {
        assertTrue(WidgetSnapshotPolicy.privacyOf(null))
        assertFalse(WidgetSnapshotPolicy.privacyOf(false))
        assertTrue(WidgetSnapshotPolicy.privacyOf(true))
    }

    @Test
    fun onlyCurrentSchemaIsAccepted() {
        assertTrue(WidgetSnapshotPolicy.hasCurrentSchema(2))
        assertFalse(WidgetSnapshotPolicy.hasCurrentSchema(null))
        assertFalse(WidgetSnapshotPolicy.hasCurrentSchema(1))
    }

    @Test
    fun countsAreClampedToZero() {
        assertEquals(0, WidgetSnapshotPolicy.count(null))
        assertEquals(0, WidgetSnapshotPolicy.count(-3))
        assertEquals(4, WidgetSnapshotPolicy.count(4))
    }

    @Test
    fun nextDoseIsEarliestFutureDose() {
        val now = 1_000L
        // 500 (geçmiş), 1500 ve 2000 (gelecek): sıradaki 1500 (indeks 1)
        assertEquals(1, WidgetSnapshotPolicy.nextIndex(listOf(500L, 1500L, 2000L), now))
    }

    @Test
    fun pastDosesAreNeverNext() {
        // Hepsi geçmişte: sıradaki yok.
        assertEquals(-1, WidgetSnapshotPolicy.nextIndex(listOf(100L, 900L), 1_000L))
    }

    @Test
    fun doseAtExactlyNowIsNotNext() {
        // Saati tam şimdi olan doz "henüz zamanı gelmemiş" sayılmaz.
        assertEquals(-1, WidgetSnapshotPolicy.nextIndex(listOf(1_000L), 1_000L))
        assertEquals(1, WidgetSnapshotPolicy.nextIndex(listOf(1_000L, 1_001L), 1_000L))
    }

    @Test
    fun emptyListHasNoNext() {
        assertEquals(-1, WidgetSnapshotPolicy.nextIndex(emptyList(), 1_000L))
    }

    @Test
    fun nextIndexIsIndependentOfListOrder() {
        // Liste sıralı değilse de en erken gelecek doz seçilir.
        assertEquals(2, WidgetSnapshotPolicy.nextIndex(listOf(5_000L, 300L, 2_000L), 1_000L))
    }
}
