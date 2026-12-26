package com.ozzkkk.ilactakip.barcode

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning

/**
 * Tur 33 (issue #70): barkod / karekod okuma köprüsü.
 *
 * Neden ayrı köprü: uygulama `BarcodeDetector` API'sini kullanıyordu, bu API Android
 * WebView'da bulunmaz; ayrıca manifestte CAMERA izni yok. Bu yüzden tarayıcı tarafı
 * sessizce "desteklenmiyor" durumuna düşüyordu.
 *
 * Çözüm: Google Code Scanner (`play-services-code-scanner`). Kamerayı Google Play
 * Hizmetleri yönetir; bu yüzden uygulamanın **kamera izni istemesi gerekmez**, tarama
 * ekranını da biz yazmayız. Cihazda Play Hizmetleri yoksa `available()` false döner ve
 * arayüz elle girişe düşer.
 */
@CapacitorPlugin(name = "BarcodeScanner")
class BarcodePlugin : Plugin() {
    // Aynı anda iki tarama açılmasın: açık çağrı burada tutulur.
    private var pendingCall: PluginCall? = null

    /** Tarayıcı bu cihazda kullanılabilir mi? (Google Play Hizmetleri şartı) */
    @PluginMethod
    fun available(call: PluginCall) {
        val status = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context)
        val ok = status == ConnectionResult.SUCCESS
        call.resolve(
            JSObject()
                .put("available", ok)
                .put("reason", if (ok) "" else "Google Play Hizmetleri gerekli (kod $status)")
        )
    }

    /**
     * Tarama ekranını açar. Başarılı olursa `{value, format}` döner.
     * Hata kodları: `no_activity`, `unavailable`, `busy`, `cancelled`, `empty`, `failed`.
     */
    @PluginMethod
    fun scan(call: PluginCall) {
        val host = activity
        if (host == null) {
            call.reject("Tarama için açık bir pencere yok.", "no_activity")
            return
        }
        val status = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context)
        if (status != ConnectionResult.SUCCESS) {
            call.reject("Bu cihazda Google Play Hizmetleri yok, barkod okuyucu çalışmaz.", "unavailable")
            return
        }
        if (pendingCall != null) {
            call.reject("Tarama zaten açık.", "busy")
            return
        }
        pendingCall = call
        val options = GmsBarcodeScannerOptions.Builder()
            .enableAutoZoom()
            .build()
        GmsBarcodeScanning.getClient(host, options).startScan()
            .addOnSuccessListener { barcode ->
                pendingCall = null
                val value = (barcode.rawValue ?: barcode.displayValue ?: "").trim()
                if (value.isEmpty()) {
                    call.reject("Barkod okundu ama değeri boş.", "empty")
                } else {
                    call.resolve(JSObject().put("value", value).put("format", barcode.format))
                }
            }
            .addOnCanceledListener {
                pendingCall = null
                call.reject("Tarama iptal edildi.", "cancelled")
            }
            .addOnFailureListener { error ->
                pendingCall = null
                call.reject("Barkod okunamadı: " + (error.message ?: "bilinmeyen hata"), "failed")
            }
    }

    /** Sayfa kapanırken bekleyen tarama varsa çağrı sahipsiz kalmasın. */
    override fun handleOnDestroy() {
        pendingCall?.reject("Tarama iptal edildi.", "cancelled")
        pendingCall = null
        super.handleOnDestroy()
    }
}
