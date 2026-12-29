package com.ozzkkk.ilactakip.widget

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar
import java.util.TimeZone

/**
 * Widget özetinin saf kuralları: gizlilik varsayılanı, sayı sınırlaması, sıradaki doz seçimi,
 * gün anahtarı/gün seçimi ve gece yarısı yenileme zamanı.
 * JSON/Android bağımlılığı olmadığı için JVM birim testleriyle doğrulanır.
 */
class WidgetSnapshotPolicyTest {

    private val istanbul: TimeZone = TimeZone.getTimeZone("Europe/Istanbul")
    private val utc: TimeZone = TimeZone.getTimeZone("UTC")

    /** Verilen yerel saat (zone) için epoch milisaniye. */
    private fun at(zone: TimeZone, year: Int, month: Int, day: Int, hour: Int, minute: Int): Long =
        Calendar.getInstance(zone).apply {
            clear()
            set(year, month - 1, day, hour, minute, 0)
        }.timeInMillis

    @Test
    fun privacyDefaultsToOnWhenKeyMissingOrNotBoolean() {
        assertTrue(WidgetSnapshotPolicy.privacyOf(null))
        assertFalse(WidgetSnapshotPolicy.privacyOf(false))
        assertTrue(WidgetSnapshotPolicy.privacyOf(true))
    }

    @Test
    fun onlyCurrentSchemaIsAccepted() {
        assertTrue(WidgetSnapshotPolicy.hasCurrentSchema(3))
        assertFalse(WidgetSnapshotPolicy.hasCurrentSchema(null))
        assertFalse(WidgetSnapshotPolicy.hasCurrentSchema(2))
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
        // 500 (geçmiş), 1500 ve 2000 (gelecek): sıradaki 1500 (indeks 1)
        assertEquals(1, WidgetSnapshotPolicy.nextIndex(listOf(500L, 1500L, 2000L), 1_000L))
    }

    @Test
    fun pastDosesAreNeverNext() {
        assertEquals(-1, WidgetSnapshotPolicy.nextIndex(listOf(100L, 900L), 1_000L))
    }

    @Test
    fun doseAtExactlyNowIsNotNext() {
        assertEquals(-1, WidgetSnapshotPolicy.nextIndex(listOf(1_000L), 1_000L))
        assertEquals(1, WidgetSnapshotPolicy.nextIndex(listOf(1_000L, 1_001L), 1_000L))
    }

    @Test
    fun emptyListHasNoNext() {
        assertEquals(-1, WidgetSnapshotPolicy.nextIndex(emptyList(), 1_000L))
    }

    @Test
    fun nextIndexIsIndependentOfListOrder() {
        assertEquals(2, WidgetSnapshotPolicy.nextIndex(listOf(5_000L, 300L, 2_000L), 1_000L))
    }

    @Test
    fun dayKeyFollowsLocalCalendarDay() {
        assertEquals("2026-12-24", WidgetSnapshotPolicy.dayKeyOf(at(istanbul, 2026, 12, 24, 23, 30), istanbul))
        assertEquals("2026-12-25", WidgetSnapshotPolicy.dayKeyOf(at(istanbul, 2026, 12, 25, 0, 1), istanbul))
    }

    @Test
    fun dayKeyDependsOnDeviceZone() {
        // 25 Aralık 00:30 İstanbul = 24 Aralık 21:30 UTC: yerel gün değişir, UTC gün değişmez.
        val instant = at(istanbul, 2026, 12, 25, 0, 30)
        assertEquals("2026-12-25", WidgetSnapshotPolicy.dayKeyOf(instant, istanbul))
        assertEquals("2026-12-24", WidgetSnapshotPolicy.dayKeyOf(instant, utc))
    }

    @Test
    fun dayKeyIsZeroPadded() {
        assertEquals("2027-01-04", WidgetSnapshotPolicy.dayKeyOf(at(istanbul, 2027, 1, 4, 9, 0), istanbul))
    }

    @Test
    fun validDayKeyFormat() {
        assertTrue(WidgetSnapshotPolicy.isValidDayKey("2026-12-24"))
        assertFalse(WidgetSnapshotPolicy.isValidDayKey("2026-1-4"))
        assertFalse(WidgetSnapshotPolicy.isValidDayKey(""))
        assertFalse(WidgetSnapshotPolicy.isValidDayKey(null))
        assertFalse(WidgetSnapshotPolicy.isValidDayKey("2026-12-24T00:00"))
    }

    @Test
    fun dayIndexFindsTodayOnly() {
        val keys = listOf("2026-12-24", "2026-12-25", "2026-12-26")
        assertEquals(1, WidgetSnapshotPolicy.dayIndex(keys, "2026-12-25"))
        // Bugün listede yoksa eski günün verisi seçilmez.
        assertEquals(-1, WidgetSnapshotPolicy.dayIndex(keys, "2026-12-27"))
    }

    @Test
    fun nextMidnightIsStartOfTomorrowPlusDelay() {
        val now = at(istanbul, 2026, 12, 24, 10, 0)
        val expected = at(istanbul, 2026, 12, 25, 0, 0) + WidgetSnapshotPolicy.MIDNIGHT_DELAY_MS
        assertEquals(expected, WidgetSnapshotPolicy.nextMidnightMs(now, istanbul))
    }

    @Test
    fun nextMidnightRollsOverYear() {
        val now = at(istanbul, 2026, 12, 31, 23, 59)
        val expected = at(istanbul, 2027, 1, 1, 0, 0) + WidgetSnapshotPolicy.MIDNIGHT_DELAY_MS
        assertEquals(expected, WidgetSnapshotPolicy.nextMidnightMs(now, istanbul))
    }

    @Test
    fun nextMidnightIsAfterNowAtLastMinuteOfDay() {
        val now = at(istanbul, 2026, 12, 24, 23, 59)
        assertTrue(WidgetSnapshotPolicy.nextMidnightMs(now, istanbul) > now)
    }

    @Test
    fun refreshUsesNextDoseWhenItComesBeforeMidnight() {
        val now = at(istanbul, 2026, 12, 24, 10, 0)
        val dose = at(istanbul, 2026, 12, 24, 11, 0)
        assertEquals(dose + WidgetSnapshotPolicy.DOSE_DELAY_MS, WidgetSnapshotPolicy.nextRefreshMs(now, dose, istanbul))
    }

    @Test
    fun refreshUsesMidnightWhenNoDoseLeftToday() {
        val now = at(istanbul, 2026, 12, 24, 21, 0)
        assertEquals(
            WidgetSnapshotPolicy.nextMidnightMs(now, istanbul),
            WidgetSnapshotPolicy.nextRefreshMs(now, null, istanbul)
        )
    }

    @Test
    fun refreshPicksMidnightWhenDoseIsAfterIt() {
        // Gece yarısından sonraki bir doz (ör. saat 00:30) gece yarısı yenilemesini geçmez.
        val now = at(istanbul, 2026, 12, 24, 23, 0)
        val lateDose = at(istanbul, 2026, 12, 25, 0, 30)
        assertEquals(
            WidgetSnapshotPolicy.nextMidnightMs(now, istanbul),
            WidgetSnapshotPolicy.nextRefreshMs(now, lateDose, istanbul)
        )
    }

    @Test
    fun refreshPicksDoseWhenItIsJustBeforeMidnight() {
        val now = at(istanbul, 2026, 12, 24, 23, 0)
        val dose = at(istanbul, 2026, 12, 24, 23, 59)
        assertEquals(dose + WidgetSnapshotPolicy.DOSE_DELAY_MS, WidgetSnapshotPolicy.nextRefreshMs(now, dose, istanbul))
    }

    @Test
    fun midnightFollowsDeviceZoneNotUtc() {
        // İstanbul'da gece yarısı, UTC'de henüz aynı gün: iki zon farklı yenileme anı verir.
        val now = at(istanbul, 2026, 12, 24, 10, 0)
        assertFalse(
            WidgetSnapshotPolicy.nextMidnightMs(now, istanbul) == WidgetSnapshotPolicy.nextMidnightMs(now, utc)
        )
    }
}
