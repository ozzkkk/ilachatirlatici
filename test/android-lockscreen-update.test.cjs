// Tur 38: Android tarafı iki sözleşme — (1) alarm kilit ekranının ÜZERİNDE açılır,
// (2) tüm APK'lar aynı sabit anahtarla imzalanır, böylece yeni sürüm eskisinin üzerine kurulur.
//
//   npm install && node test/android-lockscreen-update.test.cjs
const fs = require("node:fs");
const path = require("node:path");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const read = (...parts) => fs.readFileSync(path.join(__dirname, "..", ...parts), "utf8");
const exists = (...parts) => fs.existsSync(path.join(__dirname, "..", ...parts));

const activity = read("android", "app", "src", "main", "java", "com", "ozzkkk", "ilactakip", "alarm", "AlarmActivity.kt");
const service = read("android", "app", "src", "main", "java", "com", "ozzkkk", "ilactakip", "alarm", "AlarmService.kt");
const notifier = read("android", "app", "src", "main", "java", "com", "ozzkkk", "ilactakip", "alarm", "AlarmNotifier.kt");
const manifest = read("android", "app", "src", "main", "AndroidManifest.xml");
const styles = read("android", "app", "src", "main", "res", "values", "styles.xml");
const gradle = read("android", "app", "build.gradle");
const workflow = read(".github", "workflows", "android.yml");
const app = read("app.js");

// ---------------------------------------------------------------------------
// 1) Kilit ekranı: kilit ekranı KALDIRILMAZ, pencere üzerine çizilir
// ---------------------------------------------------------------------------
// Kullanıcının bildirdiği durum: ses geliyor, ekran yanıyor, kilit ekranı görünüyor,
// alarm penceresi görünmüyor. Sebep: requestDismissKeyguard() güvenli kilitte
// PIN/desen ekranını açıp alarmı gizliyordu.
check("requestDismissKeyguard çağrısı kaldırıldı", /requestDismissKeyguard\s*\(/.test(activity.replace(/^\s*\*.*$/gm, "")), false);
check("KeyguardManager importu kaldırıldı", /import android\.app\.KeyguardManager/.test(activity), false);
check("showWhenLocked açık", /setShowWhenLocked\(true\)/.test(activity), true);
check("turnScreenOn açık", /setTurnScreenOn\(true\)/.test(activity), true);
check("eski API bayrakları", [/FLAG_SHOW_WHEN_LOCKED/.test(activity), /FLAG_TURN_SCREEN_ON/.test(activity), /FLAG_DISMISS_KEYGUARD/.test(activity)],
  [true, true, true]);
check("öne gelince bayraklar tazelenir", /override fun onResume\(\)[\s\S]{0,220}applyLockScreenFlags\(\)/.test(activity), true);
check("bayraklar setContentView'dan önce", activity.indexOf("showOverLockScreen()") < activity.indexOf("setContentView("), true);
check("alarm teması manifestte", /android:name="\.alarm\.AlarmActivity"[\s\S]{0,600}android:theme="@style\/AppTheme\.Alarm"/.test(manifest), true);
check("manifest kilit ekranı nitelikleri", [/android:showWhenLocked="true"/.test(manifest), /android:turnScreenOn="true"/.test(manifest)], [true, true]);
check("alarm teması opak", [/<style name="AppTheme\.Alarm"/.test(styles), /<item name="android:windowIsTranslucent">false<\/item>/.test(styles),
  /<item name="android:windowBackground">#12161a<\/item>/.test(styles)], [true, true, true]);

// Tam ekran bildirim (Android 14+ izni) — pencere açılmazsa en azından teşhis edilebilsin
check("tam ekran bildirimi kullanılıyor", /setFullScreenIntent\(content, true\)/.test(notifier), true);
check("alarm kategorisi + kamuya açık görünürlük", [/CATEGORY_ALARM/.test(notifier), /VISIBILITY_PUBLIC/.test(notifier)], [true, true]);
check("kanal önemi yüksek", /IMPORTANCE_HIGH/.test(service), true);
check("izin kapalıysa günlüğe yazılır", /canUseFullScreenIntent\(\)/.test(service), true);
check("ayarlar kartı kilit ekranı iznini açıklıyor", /Kilit ekranında pencere” izni kapalı/.test(app), true);

// ---------------------------------------------------------------------------
// 2) Güncelleme: sabit debug imzası → APK eskisinin üzerine kurulur
// ---------------------------------------------------------------------------
check("sabit debug anahtarı depoda", exists("android", "app", "ilactakip-debug.p12"), true);
check("anahtar PKCS12 biçiminde", fs.readFileSync(path.join(__dirname, "..", "android", "app", "ilactakip-debug.p12"))[0], 0x30);
check("gradle sabit anahtarı kullanıyor", [/storeFile rootProject\.file\("app\/ilactakip-debug\.p12"\)/.test(gradle), /storeType "PKCS12"/.test(gradle),
  /keyAlias System\.getenv\("ILAC_DEBUG_KEY_ALIAS"\) \?: "ilactakip"/.test(gradle)], [true, true, true]);
check("debug derlemesi bu imzayı kullanıyor", /buildTypes \{[\s\S]{0,200}debug \{[\s\S]{0,200}signingConfig signingConfigs\.debug/.test(gradle), true);
check("release imzası değişmedi", /release \{[\s\S]{0,240}if \(hasKeystore\) signingConfig signingConfigs\.release/.test(gradle), true);

// versionCode her sürümde artar → Android güncellemeyi kabul eder
const version = JSON.parse(read("version.json")).version;
const parts = version.split(".").map(Number);
check("sürüm 4 parçalı", parts.length, 4);
check("versionCode artan", [parts[0] * 1000000 + parts[1] * 10000 + parts[2] * 100 + parts[3] > 2026122541, true], [true, true]);
check("gradle versionCode formülü", /appVersionCode = parts\[0\]\.toInteger\(\) \* 1000000 \+ parts\[1\]\.toInteger\(\) \* 10000/.test(gradle), true);

// İş akışı: anahtar yoksa derleme durur, imza parmak izi her koşuda yazılır
check("iş akışı anahtarı denetler", /test -f android\/app\/ilactakip-debug\.p12/.test(workflow), true);
check("iş akışı imza parmak izini yazar", [/apksigner 2>\/dev\/null/.test(workflow) || /APKSIGNER=/.test(workflow), /verify --print-certs/.test(workflow)],
  [true, true]);
check("iş akışı anahtar üretmez", /keytool\s+-genkey/.test(workflow), false);
check("sürüm notunda güncelleme bilgisi", /aynı sabit debug anahtarıyla imzalanır/.test(workflow), true);

const failed = results.filter(ok => !ok).length;
console.log("\n" + (failed ? failed + " kontrol başarısız" : "Tüm " + results.length + " kontrol geçti"));
process.exit(failed ? 1 : 0);
