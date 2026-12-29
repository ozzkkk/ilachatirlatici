package com.ozzkkk.ilactakip.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Eski ve yeni widget kayıtlarının gizlilik normalizasyonu (JSON'a bağımlı olmayan çekirdek).
 * Bu testler, WidgetDataStore.sanitize'ın kullandığı kararları doğrular.
 */
class WidgetSnapshotPolicyTest {

    @Test
    fun legacySnapshotWithoutPrivacyKeyIsPrivateAndKeepsCounts() {
        // Önceki sürümden kalan kayıt: "privacy" yok, sayılar yalnızca dizilerden gelir.
        val result = WidgetSnapshotPolicy.normalize(
            WidgetSnapshotPolicy.Input(
                privacyKey = null,
                medicineCountKey = null,
                todayCountKey = null,
                medicineListLength = 2,
                todayListLength = 3
            )
        )
        assertTrue(result.privacy)
        assertEquals(2, result.medicineCount)
        assertEquals(3, result.todayCount)
        assertFalse(result.keepLists)
    }

    @Test
    fun privacyTrueWithLeakedListsKeepsExistingCountSummary() {
        // privacy=true ama ilaç dizileri doluysa özet sayılar anahtardan korunur.
        val result = WidgetSnapshotPolicy.normalize(
            WidgetSnapshotPolicy.Input(
                privacyKey = true,
                medicineCountKey = 5,
                todayCountKey = 2,
                medicineListLength = 3,
                todayListLength = 3
            )
        )
        assertTrue(result.privacy)
        assertEquals(5, result.medicineCount)
        assertEquals(2, result.todayCount)
        assertFalse(result.keepLists)
    }

    @Test
    fun privacyTrueWithoutCountKeysUsesListLengths() {
        val result = WidgetSnapshotPolicy.normalize(
            WidgetSnapshotPolicy.Input(true, null, null, 4, 1)
        )
        assertEquals(4, result.medicineCount)
        assertEquals(1, result.todayCount)
        assertFalse(result.keepLists)
    }

    @Test
    fun privacyFalseKeepsNormalDataAndLists() {
        val result = WidgetSnapshotPolicy.normalize(
            WidgetSnapshotPolicy.Input(false, 2, 3, 2, 3)
        )
        assertFalse(result.privacy)
        assertEquals(2, result.medicineCount)
        assertEquals(3, result.todayCount)
        assertTrue(result.keepLists)
    }

    @Test
    fun normalizationIsIdempotent() {
        // Temizlenmiş kayıt (privacy=true, sayı anahtarları, boş diziler) tekrar işlenince değişmez.
        val first = WidgetSnapshotPolicy.normalize(
            WidgetSnapshotPolicy.Input(null, null, null, 2, 3)
        )
        val second = WidgetSnapshotPolicy.normalize(
            WidgetSnapshotPolicy.Input(first.privacy, first.medicineCount, first.todayCount, 0, 0)
        )
        assertEquals(first, second)
    }

    @Test
    fun negativeCountsAreClampedToZero() {
        val result = WidgetSnapshotPolicy.normalize(
            WidgetSnapshotPolicy.Input(null, -1, -4, 0, 0)
        )
        assertEquals(0, result.medicineCount)
        assertEquals(0, result.todayCount)
    }
}
