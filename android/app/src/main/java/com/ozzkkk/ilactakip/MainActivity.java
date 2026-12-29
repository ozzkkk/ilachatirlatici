package com.ozzkkk.ilactakip;

import android.os.Bundle;
import android.webkit.WebView;

import androidx.core.splashscreen.SplashScreen;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.BridgeActivity;

import com.ozzkkk.ilactakip.alarm.AlarmPlugin;
import com.ozzkkk.ilactakip.widget.WidgetBridgePlugin;
import com.ozzkkk.ilactakip.widget.WidgetDiagnosticsPlugin;

public class MainActivity extends BridgeActivity {
    // Durum çubuğu / navigasyon çubuğu yüksekliği (dp = CSS px) — web katmanına aktarılır.
    private int safeTop = -1;
    private int safeBottom = -1;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // AndroidX açılış ekranını super.onCreate öncesinde kur; geçiş temasını uygula.
        SplashScreen.installSplashScreen(this);
        // Tam ekran alarm köprüsü (kilit ekranında çalan ilaç/randevu alarmı).
        registerPlugin(AlarmPlugin.class);
        // Yedek/rapor dosyalarını İndirilenler'e yazan ve paylaşan köprü (Tur 30).
        registerPlugin(SaveFilePlugin.class);
        // Ana ekran widget'ı için tek yönlü veri köprüsü.
        registerPlugin(WidgetBridgePlugin.class);
        // Widget teşhis raporu (yalnız debug): Android/data gizli olduğu için raporu
        // uygulama içinde gösterir ve metin olarak paylaştırır (Issue #121).
        registerPlugin(WidgetDiagnosticsPlugin.class);
        super.onCreate(savedInstanceState);
        WebView webView = getBridge() == null ? null : getBridge().getWebView();
        if (webView != null) {
            webView.setBackgroundColor(android.graphics.Color.parseColor("#176b52"));
        }
        trackSafeAreaInsets();
    }

    /**
     * Android 15+ (targetSdk 35) uygulamayı zorunlu olarak edge-to-edge çizer; bu yüzden sayfanın
     * en üstündeki başlık durum çubuğunun altında kalabiliyor. Gerçek çentik/durum çubuğu
     * yüksekliğini CSS'e (--safe-top / --safe-bottom) aktarıyoruz; Android WebView'da
     * env(safe-area-inset-top) her zaman durum çubuğunu bildirmediği için bu yol gerekiyor.
     */
    private void trackSafeAreaInsets() {
        ViewCompat.setOnApplyWindowInsetsListener(getWindow().getDecorView(), (view, insets) -> {
            Insets bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            float density = getResources().getDisplayMetrics().density;
            safeTop = Math.round(bars.top / density);
            safeBottom = Math.round(bars.bottom / density);
            pushSafeAreaInsets();
            return insets;
        });
    }

    /** Çentik bilgisi sayfa yüklenmeden geldiyse tekrar gönderilir. */
    private void pushSafeAreaInsets() {
        if (safeTop < 0) return;
        WebView webView = getBridge() == null ? null : getBridge().getWebView();
        if (webView == null) return;
        String js = "document.documentElement.style.setProperty('--safe-top','" + safeTop + "px');"
            + "document.documentElement.style.setProperty('--safe-bottom','" + safeBottom + "px');";
        webView.evaluateJavascript(js, null);
    }

    @Override
    public void onResume() {
        super.onResume();
        // Sayfa yeniden yüklendiyse (ya da ilk açılışta kaçırıldıysa) değerleri tazele.
        pushSafeAreaInsets();
    }

    @Override
    public void onConfigurationChanged(android.content.res.Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        pushSafeAreaInsets();
    }
}
