package com.ozzkkk.ilactakip.alarm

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

    /**
     * Tur 38 — kilit ekranı sorunu:
     *  Eski kod `requestDismissKeyguard()` çağırıyordu. Güvenli kilit (PIN/desen/parmak izi)
     *  varsa bu çağrı kilidi AÇMAZ, ekranın üzerine **kilit ekranının kendisini** getirir:
     *  alarm sesi çalıyor, ekran yanıyor, kilit ekranı görünüyor ama alarm penceresi
     *  görünmüyordu. Artık kilit ekranı hiç kaldırılmaya çalışılmaz; pencere
     *  `showWhenLocked` ile kilit ekranının ÜZERİNE çizilir (kilit açılmadan kullanılabilir).
     */
    private fun showOverLockScreen() {
        // Eski API'lerde de çalışan bayraklar (27+ için aşağıdaki yeni API'ler de uygulanır).
        @Suppress("DEPRECATION")
        window.addFlags(
            WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD or
                WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        )
        applyLockScreenFlags()
        setVolumeControlStream(AudioManager.STREAM_ALARM)
    }

    /** 27+ API'ler: pencere kilit ekranının üzerinde kalsın ve ekranı uyandırsın. */
    private fun applyLockScreenFlags() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    override fun onResume() {
        super.onResume()
        // Bazı üretici yazılımları pencereyi kilit ekranının arkasına atabiliyor:
        // öne gelince bayraklar tazelenir.
        applyLockScreenFlags()
    }

    private fun buildLayout(): View {
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setPadding(dp(20), dp(28), dp(20), dp(28))
            setBackgroundColor(Color.parseColor("#0d1217"))
        }
        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dp(24), dp(28), dp(24), dp(24))
            layoutParams = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            )
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = dp(28).toFloat()
                setColor(Color.parseColor("#182028"))
                setStroke(dp(1), Color.parseColor("#27323d"))
            }
        }
        val iconBadge = TextView(this).apply {
            text = "⏰"
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 40f)
            gravity = Gravity.CENTER
            layoutParams = LinearLayout.LayoutParams(dp(84), dp(84)).also { it.setMargins(0, 0, 0, dp(12)) }
            background = GradientDrawable().apply {
                shape = GradientDrawable.OVAL
                setColor(Color.parseColor("#24303c"))
            }
        }
        card.addView(iconBadge)
        card.addView(text(titleText, 24f, Color.WHITE, bold = true))
        card.addView(text(bodyText, 17f, Color.parseColor("#e6f4ee"), bold = true))
        val snoozeInfo = if (snoozeCount > 0) "Erteleme: " + minOf(snoozeCount, SNOOZE_LIMIT) + "/" + SNOOZE_LIMIT else ""
        if (snoozeInfo.isNotEmpty()) {
            card.addView(text(snoozeInfo, 13f, Color.parseColor("#9fb0bb"), bold = false))
        }
        card.addView(button(doneLabel, Color.parseColor("#176b52"), Color.WHITE, radiusDp = 18, topMarginDp = 18) { dismiss("taken") })
        // Tur 32: tek "5 dk" yerine üç erteleme seçeneği (5 / 10 / 15 dk).
        if (snoozeCount < SNOOZE_LIMIT) {
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).also { it.setMargins(0, dp(10), 0, 0) }
            }
            for (minutes in SNOOZE_CHOICES) {
                val choice = button(minutes.toString() + " dk", Color.parseColor("#243040"), Color.WHITE, radiusDp = 14, topMarginDp = 0) {
                    snooze(minutes)
                }.apply {
                    layoutParams = LinearLayout.LayoutParams(0, dp(50), 1f).also { it.setMargins(dp(4), 0, dp(4), 0) }
                }
                row.addView(choice)
            }
            card.addView(row)
        } else {
            card.addView(
                text("Erteleme hakkı doldu (en fazla " + SNOOZE_LIMIT + ")", 13f, Color.parseColor("#9fb0bb"), bold = false)
            )
        }
        card.addView(button("Kapat", Color.parseColor("#222c36"), Color.parseColor("#d8e2e8"), radiusDp = 18, topMarginDp = 10) { dismiss("skipped") })
        root.addView(card)
        return root
    }

    private fun text(value: String, size: Float, color: Int, bold: Boolean): TextView {
        return TextView(this).apply {
            text = value
            setTextColor(color)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, size)
            gravity = Gravity.CENTER
            if (bold) setTypeface(typeface, android.graphics.Typeface.BOLD)
            setPadding(0, dp(5), 0, dp(5))
        }
    }

    private fun button(
        label: String,
        background: Int,
        textColor: Int,
        radiusDp: Int = 18,
        topMarginDp: Int = 10,
        onClick: () -> Unit
    ): Button {
        return Button(this).apply {
            text = label
            setTextColor(textColor)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
            stateListAnimator = null
            backgroundTintList = null
            this.background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = dp(radiusDp).toFloat()
                setColor(background)
            }
            val params = LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(54))
            params.setMargins(0, dp(topMarginDp), 0, 0)
            layoutParams = params
            isAllCaps = false
            setOnClickListener { onClick() }
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    /**
     * Erteleme kararı servise bırakılır: kayıt, yeni alarm (5/10/15 dk) ve kuyruktaki
     * sıradaki alarmın başlatılması AlarmService'te tek yerden yapılır.
     */
    private fun snooze(minutes: Int) {
        if (snoozeCount >= SNOOZE_LIMIT) {
            decide(AlarmService.ACTION_DISMISS, "missed")
            return
        }
        decide(AlarmService.ACTION_SNOOZE, null, minutes)
    }

    /** Kararı (kullandım/kapat) servise iletir; servis sesi keser ve sıradakine geçer. */
    private fun dismiss(action: String) {
        decide(AlarmService.ACTION_DISMISS, action)
    }

    private fun decide(serviceAction: String, alarmAction: String?, minutes: Int = 0) {
        handler.removeCallbacks(closeTask)
        try {
            val intent = Intent(this, AlarmService::class.java).apply {
                action = serviceAction
                if (alarmAction != null) putExtra("action", alarmAction)
                if (minutes > 0) putExtra("minutes", minutes)
            }
            startService(intent)
        } catch (error: Exception) {
            // Servise ulaşılamazsa sesi doğrudan kendimiz kısmaya çalışırız.
            try { stopService(Intent(this, AlarmService::class.java)) } catch (inner: Exception) { }
        }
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
        private val SNOOZE_CHOICES = intArrayOf(5, 10, 15)
        private const val MAX_OPEN_MS = 10 * 60 * 1000L
    }
}
