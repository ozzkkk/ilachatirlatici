package com.ozzkkk.ilactakip.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.content.ContextCompat

/** AlarmManager zamanı gelince alarm servisini (ses + bildirim) başlatır. */
class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_ALARM) return
        val serviceIntent = Intent(context, AlarmService::class.java).apply {
            action = AlarmService.ACTION_START
            putExtra("id", intent.getStringExtra("id") ?: "")
            putExtra("at", intent.getLongExtra("at", System.currentTimeMillis()))
            putExtra("title", intent.getStringExtra("title") ?: "İlaç zamanı")
            putExtra("body", intent.getStringExtra("body") ?: "")
            putExtra("sound", intent.getBooleanExtra("sound", true))
            putExtra("vibrate", intent.getBooleanExtra("vibrate", true))
            putExtra("snooze", intent.getIntExtra("snooze", 0))
            putExtra("doneLabel", intent.getStringExtra("doneLabel") ?: "Tamam")
        }
        try {
            ContextCompat.startForegroundService(context, serviceIntent)
        } catch (error: Exception) {
            Log.w(TAG, "Alarm servisi başlatılamadı", error)
        }
    }

    companion object {
        const val ACTION_ALARM = "com.ozzkkk.ilactakip.action.ALARM"
        private const val TAG = "AlarmReceiver"
    }
}
