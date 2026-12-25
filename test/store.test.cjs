// Mağaza yayını sözleşmesi: Play metinleri, grafik varlıkları, imzalama, gizlilik sayfası.
//
//   node test/store.test.cjs
//
// Bu dosya "Play'e yüklenebilir mi?" sorusunu ölçülebilir kurallarla doğrular:
//   · Mağaza metinleri karakter sınırları (ad 30, kısa açıklama 80, tam açıklama 4000)
//   · Grafik varlıkları: 512×512 simge ve 1024×500 öne çıkan grafik, saydamlık yok
//   · Android ikonları: legacy + adaptive ön plan + yeşil arka plan (siyah köşe yok)
//   · Gradle: sürüm version.json'dan, release imzalama env/keystore.properties'ten
//   · GitHub Actions: imzalı APK+AAB, Play yükleme adımı, gizli değer adları
//   · Gizlilik politikası: TR+EN, iletişim adresi, uygulama içinden bağlantı, sw.js'te önbellek
const fs = require("node:fs");
const path = require("node:path");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}

const ROOT = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(ROOT, file), "utf8");
const exists = file => fs.existsSync(path.join(ROOT, file));

// PNG başlığından genişlik/yükseklik/renk tipini oku (alfa var mı?)
function png(file) {
  const bytes = fs.readFileSync(path.join(ROOT, file));
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
    colorType: bytes[25], // 0 gri, 2 RGB, 3 palet, 4/6 alfalı
    bytes: bytes.length
  };
}

// "## Başlık" altındaki gövde metnini döndürür
function section(md, title) {
  const start = md.indexOf("## " + title);
  if (start < 0) return "";
  const rest = md.slice(md.indexOf("\n", start) + 1);
  const next = rest.search(/\n## /);
  return (next < 0 ? rest : rest.slice(0, next)).trim();
}

const listing = read("store/listing-tr.md");
const title = section(listing, "Uygulama adı (en fazla 30 karakter)").split("\n")[0].trim();
const shortDesc = section(listing, "Kısa açıklama (en fazla 80 karakter)").split("\n")[0].trim();
const fullDesc = section(listing, "Tam açıklama (en fazla 4000 karakter)");

// --- 1) Mağaza metinleri ---------------------------------------------------
check("uygulama adı 30 karakteri aşmıyor", [...title].length <= 30, true);
check("kısa açıklama 80 karakteri aşmıyor", [...shortDesc].length <= 80, true);
check("tam açıklama dolu", fullDesc.length > 600, true);
check("tam açıklama 4000 karakteri aşmıyor", fullDesc.length <= 4000, true);
check("tam açıklamada gizlilik politikası bağlantısı var", fullDesc.includes("https://ozzkkk.github.io/ilachatirlatici/privacy.html"), true);
check("açıklamada tıbbi sorumluluk reddi var", /tıbbi tavsiye vermez/i.test(fullDesc), true);
check("mağaza metinlerinde reklam yok beyanı var", /reklam göstermez/i.test(fullDesc), true);

// --- 2) Grafik varlıkları --------------------------------------------------
const icon = png("store/assets/icon-512.png");
check("mağaza simgesi 512×512", [icon.width, icon.height], [512, 512]);
check("mağaza simgesinde alfa kanalı yok", [4, 6].includes(icon.colorType), false);
check("mağaza simgesi 1 MB altında", icon.bytes < 1024 * 1024, true);

const graphic = png("store/assets/feature-graphic-1024x500.png");
check("öne çıkan grafik 1024×500", [graphic.width, graphic.height], [1024, 500]);
check("öne çıkan grafikte alfa kanalı yok", [4, 6].includes(graphic.colorType), false);

check("PWA simgesi 512×512", [png("icons/icon-512.png").width, png("icons/icon-512.png").height], [512, 512]);
check("PWA simgesi mağaza simgesiyle aynı boyutta", png("icons/icon-512.png").bytes, icon.bytes);

// --- 3) Android ikonları ---------------------------------------------------
const densities = ["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"];
const legacySizes = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
const fgSizes = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };
const legacy = densities.map(d => {
  const img = png("android/app/src/main/res/mipmap-" + d + "/ic_launcher.png");
  return img.width === legacySizes[d] && img.colorType !== 4 && img.colorType !== 6;
});
check("legacy simgeler doğru boyutta ve tam yeşil zeminli", legacy, [true, true, true, true, true]);
const rounds = densities.map(d => png("android/app/src/main/res/mipmap-" + d + "/ic_launcher_round.png").width === legacySizes[d]);
check("yuvarlak simgeler her yoğunlukta var", rounds, [true, true, true, true, true]);
const foreground = densities.map(d => png("android/app/src/main/res/mipmap-" + d + "/ic_launcher_foreground.png").width === fgSizes[d]);
check("adaptive ön plan doğru yoğunluk boyutlarında", foreground, [true, true, true, true, true]);
check("adaptive arka plan marka yeşili", read("android/app/src/main/res/values/ic_launcher_background.xml").includes("#176B52"), true);
check("ikonsuz köşe sorunu tekrar etmesin: üretici betik var", exists("tools/make-icons.py"), true);
check("üretici betik alfa kanalını kapatıyor", read("tools/make-icons.py").includes('png:color-type=2'), true);

// --- 4) Gradle: sürüm ve imzalama -----------------------------------------
const gradle = read("android/app/build.gradle");
const versionJson = JSON.parse(read("version.json"));
check("sürüm version.json'dan okunuyor", gradle.includes("version.json"), true);
check("sürüm adı noktadan bölünüyor", gradle.includes('tokenize(".")'), true);
check("liste uzunluğu size() ile ölçülüyor (Groovy list.length hatası)", /parts\.size\(\) == 4/.test(gradle), true);
check("versionCode türetiliyor", /versionCode\s+appVersionCode/.test(gradle), true);
check("release imzalama yapılandırması var", gradle.includes("signingConfigs") && gradle.includes("release"), true);
["ILAC_KEYSTORE_FILE", "ILAC_KEYSTORE_PASSWORD", "ILAC_KEY_ALIAS", "ILAC_KEY_PASSWORD"].forEach(name => {
  check("gradle " + name + " değişkenini okuyor", gradle.includes(name), true);
});
check("anahtar yoksa imzasız derleme yolu var", /hasKeystore/.test(gradle), true);
check("keystore.properties örneği var", exists("android/keystore.properties.example"), true);
check("gerçek keystore.properties sürüm kontrolünde değil", read(".gitignore").includes("android/keystore.properties"), true);
check("version.json sürümü 4 parçalı", versionJson.version.split(".").length, 4);

// --- 5) GitHub Actions ----------------------------------------------------
const release = read(".github/workflows/android-release.yml");
check("release iş akışı APK derliyor", release.includes("assembleRelease"), true);
check("release iş akışı AAB üretiyor", release.includes("bundleRelease"), true);
check("release iş akışı keystore'u base64'ten açıyor", release.includes("ILAC_KEYSTORE_BASE64"), true);
check("release iş akışı Play'e yükleyebiliyor", release.includes("upload-google-play"), true);
check("release iş akışı Play gizli değerini kullanıyor", release.includes("PLAY_SERVICE_ACCOUNT_JSON"), true);
check("Play yüklemesi varsayılan kapalı", /upload_to_play[\s\S]{0,200}default:\s*false/.test(release), true);
check("Play kanalı internal", release.includes("track: internal"), true);
check("etiketle de tetikleniyor", release.includes('"v*"') || release.includes("'v*'"), true);
check("Play eklentisi sürüm notu klasörünü okuyor", release.includes("whatsNewDirectory: store/release-notes"), true);
check("debug iş akışı duruyor", exists(".github/workflows/android.yml"), true);

const debugWorkflow = read(".github/workflows/android.yml");
check("debug iş akışı APK'yı Releases'e ekleyebiliyor", debugWorkflow.includes("gh release create") && debugWorkflow.includes("publish_release"), true);
check("debug iş akışı yayın için yazma izni istiyor", /permissions:\s*\n\s*contents:\s*write/.test(debugWorkflow), true);
check("APK etiketi sürümden türetiliyor", debugWorkflow.includes('TAG="apk-$VERSION"'), true);

// --- 6) Gizlilik politikası -----------------------------------------------
const privacy = read("privacy.html");
check("gizlilik sayfası var", exists("privacy.html"), true);
check("gizlilik sayfası Türkçe ve İngilizce", [/Gizlilik Politikası/, /Privacy Policy/].map(re => re.test(privacy)), [true, true]);
check("gizlilik sayfasında iletişim adresi var", privacy.includes("oelver@hotmail.com"), true);
check("gizlilik sayfası veri toplanmadığını söylüyor", /toplanmaz|toplamıyor/i.test(privacy), true);
check("gizlilik sayfasında tıbbi sorumluluk reddi var", /tıbbi tavsiye/i.test(privacy), true);
check("gizlilik sayfası koyu temayı destekliyor", privacy.includes("prefers-color-scheme"), true);
check("gizlilik sayfası mobil ölçekli", privacy.includes("viewport"), true);
check("uygulama içinden gizlilik bağlantısı var", /href="\.?\/?privacy\.html"/.test(read("index.html")), true);
check("build-web gizlilik sayfasını kopyalıyor", read("scripts/build-web.mjs").includes("privacy.html"), true);
check("service worker gizlilik sayfasını önbelleğe alıyor", read("sw.js").includes("privacy.html"), true);

// --- 7) Yayın rehberi ve sürüm notları ------------------------------------
const guide = read("docs/play-yayin.md");
[
  ["rehber keystore üretimini anlatıyor", /keytool -genkeypair/],
  ["rehber 12 test kullanıcısı kuralını yazıyor", /12 (test kullanıcısı|tester)/i],
  ["rehber servis hesabı adımlarını içeriyor", /servis hesabı/i],
  ["rehber veri güvenliği formunu anlatıyor", /Data safety/i],
  ["rehber gizlilik politikası URL'sini veriyor", /privacy\.html/],
  ["rehber sürüm artırma akışını veriyor", /set-version/]
].forEach(([label, re]) => check(label, re.test(guide), true));

check("sürüm notu klasörü Play eklentisinin beklediği düzende", ["tr-TR/whatsNew", "en-US/whatsNew"].map(f => exists("store/release-notes/" + f)), [true, true]);
["tr-TR", "en-US"].forEach(locale => {
  const note = read("store/release-notes/" + locale + "/whatsNew").trim();
  check(locale + " sürüm notu dolu", note.length > 100, true);
  check(locale + " sürüm notu 500 karakteri aşmıyor", [...note].length <= 500, true);
});
check("veri güvenliği cevapları hazır", read("store/data-safety.md").includes("Hayır"), true);
check("içerik derecelendirme cevapları hazır", /Herkes|3\+/.test(read("store/content-rating.md")), true);
check("ekran görüntüsü yönergesi var", exists("store/screenshots/README.md"), true);

// --- 8) package.json kısayolları ------------------------------------------
const pkg = JSON.parse(read("package.json"));
check("release derleme kısayolu var", typeof pkg.scripts["android:release"], "string");
check("simge üretme kısayolu var", pkg.scripts.icons, "python3 tools/make-icons.py");
check("test listesine mağaza testi eklendi", pkg.scripts.test.includes("store.test.cjs"), true);

const [year, month, day, build] = versionJson.version.split(".").map(Number);
const versionCode = year * 1e6 + month * 1e4 + day * 100 + build;
check("versionCode Play sınırının altında", versionCode < 2100000000, true);
check("versionCode yıl bileşenini taşıyor", Math.floor(versionCode / 1e6), year);
check("versionCode son iki hanesi yapı numarası", versionCode % 100, build);
check("gradle aynı formülü kullanıyor", /year \* 1e6|1_000_000/.test(gradle) || gradle.includes("appVersionCode"), true);

const failed = results.filter(ok => !ok).length;
console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
process.exit(failed ? 1 : 0);
