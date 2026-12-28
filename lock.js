// PIN kripto ve kilitleme politikası modülü — Tur 50, inceleme raporu Aşama 5 / 7.1 dördüncü dilim.
// PBKDF2-SHA256 özetleme, eski v1 uyumluluk özeti, yanlış deneme bekleme hesabı.
// persistSettings ve DOM ($) gerektiren işlevler (verifyPinStored, setPinStored,
// lockPinFailed, lockPinSucceeded) app.js içinde kalır.
//
// Yükleme sırası: common.js → settings.js → theme.js → lock.js → reminders.js → app.js.

// ---- Uygulama kilidi (PIN) --------------------------------------------
// Tur 43 (#90): PIN artık Web Crypto PBKDF2 ile rastgele tuzdan türetilir
// (rapor bulgusu 3.1). Kayıt biçimi: {v:2, salt, hash, it}. Web Crypto yoksa
// (eski WebView) eski iki turlu özet DEVAM EDEN uyumluluk için kalır ve giriş
// başarılı olduğunda PBKDF2'ye yükseltilir. PIN tek başına verileri ŞİFRELEMEZ;
// yalnız uygulama ekranını kilitler (açıklama gizlilik sayfasında).
const PIN_PBKDF2_ITERATIONS = 100000;
function pinCryptoSubtle() {
  return typeof window !== "undefined" && window.crypto && window.crypto.subtle
    && typeof window.crypto.subtle.importKey === "function" ? window.crypto.subtle : null;
}
function pinHash(pin) {
  const text = "ilac-takip|" + String(pin || "");
  let h1 = 5381, h2 = 52711;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = ((h1 * 33) ^ code) >>> 0;
    h2 = ((h2 * 31) + code) >>> 0;
  }
  return h1.toString(16).padStart(8, "0") + h2.toString(16).padStart(8, "0");
}
const pinHexFromBytes = bytes => Array.from(new Uint8Array(bytes)).map(b => b.toString(16).padStart(2, "0")).join("");
async function pinSalt() {
  const bytes = new Uint8Array(16);
  window.crypto.getRandomValues(bytes);
  return pinHexFromBytes(bytes);
}
// Aynı algoritma hem kayıt hem doğrulamada kullanılır: PBKDF2-SHA256, 100.000 tur, 256 bit.
async function pinHashV2(pin, saltHex) {
  const subtle = pinCryptoSubtle();
  if (!subtle) throw new Error("Web Crypto kullanılamıyor.");
  const encoder = new TextEncoder();
  const key = await subtle.importKey("raw", encoder.encode(String(pin || "")), "PBKDF2", false, ["deriveBits"]);
  const salt = Uint8Array.from((String(saltHex || "").match(/.{2}/g) || []).map(byte => parseInt(byte, 16)));
  const bits = await subtle.deriveBits({name: "PBKDF2", salt, iterations: PIN_PBKDF2_ITERATIONS, hash: "SHA-256"}, key, 256);
  return pinHexFromBytes(bits);
}

// Yanlış deneme sınırı: 3. denemeden sonra artan bekleme (30 sn → 5 dk üst sınır).
const PIN_FAIL_THRESHOLD = 3;
const PIN_FAIL_BASE_SECONDS = 30;
const PIN_FAIL_MAX_SECONDS = 300;
function pinLockRemainingSeconds(now = Date.now()) {
  return Math.max(0, Math.ceil((Number(settings.lockUntil || 0) - now) / 1000));
}
function pinLockSecondsForFails(fails) {
  if (Number(fails || 0) < PIN_FAIL_THRESHOLD) return 0;   // eşik altında bekleme yok
  return Math.min(PIN_FAIL_MAX_SECONDS, PIN_FAIL_BASE_SECONDS * Math.pow(2, Number(fails || 0) - PIN_FAIL_THRESHOLD));
}
function pinLockedMessage(seconds) {
  return "Çok fazla yanlış deneme. " + seconds + " saniye sonra tekrar deneyin.";
}
