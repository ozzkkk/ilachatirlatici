package com.ozzkkk.ilactakip.alarm

import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

/**
 * Kilit ekranının üzerinde açılan tam ekran alarm penceresi.
 * "Kullandım", "5 dk ertele" (en fazla 4 kez) ve "Kapat" düğmelerini gösterir;
 * sonuç AlarmActions'a yazılır, web katmanı uygulama öne gelince bunu okur.
 */
class AlarmActivity : AppCompatActivity() {
    private var alarmId: String = ""
    private var titleText: String = ""
    private var bodyText: String = ""
    private var doneLabel: String = "Tamam"
    private var soundOn: Boolean = true
    private var vibrateOn: Boolean = true
    private var snoozeCount: Int = 0
    private val handler = Handler(Looper.getMainLooper())
    private val closeTask = Runnable { dismiss("skipped") }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        showOverLockScreen()
        val extras = intent
        alarmId = extras.getStringExtra("id") ?: ""
        titleText = extras.getStringExtra("title") ?: "İlaç zamanı"
        bodyText = extras.getStringExtra("body") ?: ""
        doneLabel = extras.getStringExtra("doneLabel") ?: "Tamam"
        soundOn = extras.getBooleanExtra("sound", true)
        vibrateOn = extras.getBooleanExtra("vibrate", true)
        snoozeCount = extras.getIntExtra("snooze", 0)
        if (alarmId.isBlank()) {
            finish()
            return
        }
        setContentView(buildLayout())
        handler.postDelayed(closeTask, MAX_OPEN_MS)
    }

    private fun showOverLockScreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            try {
                val keyguard = getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager
                keyguard?.requestDismissKeyguard(this, null)
            } catch (error: Exception) {
                // Kilit ekranı açılamazsa pencere yine de üstte gösterilir.
            }
        }
        setVolumeControlStream(AudioManager.STREAM_ALARM)
    }

    private fun buildLayout(): View {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(24), dp(32), dp(24), dp(32))
            setBackgroundColor(Color.parseColor("#12161a"))
        }
        root.addView(text("⏰", 46f, Color.parseColor("#ffcc66"), bold = false))
        root.addView(text(titleText, 24f, Color.WHITE, bold = true))
        root.addView(text(bodyText, 18f, Color.parseColor("#e6f4ee"), bold = true))
        root.addView(
            text(
                if (snoozeCount > 0) "Erteleme: " + minOf(snoozeCount, SNOOZE_LIMIT) + "/" + SNOOZE_LIMIT else "",
                14f, Color.parseColor("#9fb0bb"), bold = false
            )
        )
        root.addView(button(doneLabel, Color.parseColor("#176b52"), Color.WHITE) { dismiss("taken") })
        val snoozeButton = button(
            if (snoozeCount >= SNOOZE_LIMIT) "Erteleme hakkı doldu" else "5 dk ertele",
            Color.parseColor("#243040"), Color.WHITE
        ) { snooze() }
        snoozeButton.isEnabled = snoozeCount < SNOOZE_LIMIT
        snoozeButton.alpha = if (snoozeButton.isEnabled) 1f else 0.5f
        root.addView(snoozeButton)
        root.addView(button("Kapat", Color.parseColor("#243040"), Color.parseColor("#d8e2e8")) { dismiss("skipped") })
        return root
    }

    private fun text(value: String, size: Float, color: Int, bold: Boolean): TextView {
        return TextView(this).apply {
            text = value
            setTextColor(color)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
            gravity = Gravity.CENTER
            if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
            setPadding(0, dp(6), 0, dp(6))
        }
    }

    private fun button(label: String, background: Int, textColor: Int, onClick: () -> Unit): Button {
        return Button(this).apply {
            text = label
            setTextColor(textColor)
            backgroundTintList = ColorStateList.valueOf(background)
            val params = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(54))
            params.setMargins(0, dp(10), 0, 0)
            layoutParams = params
            isAllCaps = false
            setOnClickListener { onClick() }
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun snooze() {
        if (snoozeCount < SNOOZE_LIMIT) {
            AlarmActions.record(this, alarmId, "snoozed")
            AlarmScheduler.schedule(
                this,
                alarmId,
                System.currentTimeMillis() + SNOOZE_MS,
                titleText,
                bodyText,
                soundOn,
                vibrateOn,
                snoozeCount + 1,
                doneLabel
            )
        } else {
            AlarmActions.record(this, alarmId, "missed")
        }
        stopAlarm()
    }

    private fun dismiss(action: String) {
        AlarmActions.record(this, alarmId, action)
        stopAlarm()
    }

    private fun stopAlarm() {
        handler.removeCallbacks(closeTask)
        try { stopService(Intent(this, AlarmService::class.java)) } catch (error: Exception) { }
        finish()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        dismiss("skipped")
    }

    override fun onDestroy() {
        handler.removeCallbacks(closeTask)
        super.onDestroy()
    }

    companion object {
        private const val SNOOZE_LIMIT = 4
        private const val SNOOZE_MS = 5 * 60 * 1000L
        private const val MAX_OPEN_MS = 10 * 60 * 1000L
    }
}
