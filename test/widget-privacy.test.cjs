// PR: Android ana ekran widget'ı gizlilik koruması (notificationPrivacy).
// - Gizlilik açıkken ilaç adı, stok ve kimlik köprüden geçmez; yalnızca sayılar gider.
// - Gizlilik kapalıyken mevcut ad/stok görünümü korunur.
// - Ayar uygulama içinde, başka sekmede ve yedek geri yüklemede değişince widget hemen güncellenir.
// - Android kaynakları: sayılar saklanır, eski/eksik veri güvenli tarafta gizli kabul edilir.
const fs = require("fs");
const path = require("path");
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const tick = (ms = 60) => new Promise(resolve => setTimeout(resolve, ms));
const STORE = "ilac-hatirlatici-v1";
const REMINDER_STORE = "ilac-takip-reminders-v1";
const SETTINGS_STORE = "ilac-takip-settings-v1";
const SECRET_NAMES = ["Prograf", "Ecopirin"];

const records = [
  medicine({ id: "m1", name: "Prograf 1 mg", stock: 28, dailyUse: 2, doseUnit: "kapsül" }),
  medicine({ id: "m2", name: "Ecopirin 100 mg", stock: 10, dailyUse: 1, doseUnit: "tablet" })
];
const reminders = [
  { id: "r1", kind: "medicine", medicineId: "m1", repeat: "daily", time: "09:00", startDate: "2026-12-01", enabled: true },
  { id: "r2", kind: "medicine", medicineId: "m2", repeat: "daily", time: "21:00", startDate: "2026-12-01", enabled: true }
];

function harness(settings, extra = {}) {
  const syncCalls = [];
  const storage = { [REMINDER_STORE]: reminders, ...extra.storage };
  if (settings !== undefined) storage[SETTINGS_STORE] = settings;
  const app = createApp({
    when: [2026, 12, 24, 10, 0],
    records: extra.records || records,
    storage,
    stub: window => {
      window.Capacitor = {
        isNativePlatform: () => true,
        Plugins: { WidgetBridge: { sync: async payload => { syncCalls.push(payload); return { saved: true }; }, clear: async () => ({ cleared: true }) } }
      };
    }
  });
  return { app, syncCalls, last: () => syncCalls[syncCalls.length - 1] };
}
const hasSecret = payload => SECRET_NAMES.some(name => JSON.stringify(payload).includes(name));

(async () => {
  // 1) Gizlilik AÇIK (varsayılan)
  let h = harness(undefined);
  await tick();
  let p = h.last();
  check("varsayılan (açık): payload privacy=true", p.privacy, true);
  check("varsayılan (açık): ilaç listesi boş", p.medicines, []);
  check("varsayılan (açık): bugünkü liste boş", p.todayItems, []);
  check("varsayılan (açık): ilaç adı/stok/kimlik payload'da yok", hasSecret(p) || JSON.stringify(p).includes("kapsül"), false);
  check("varsayılan (açık): kayıtlı ilaç sayısı gider", p.medicineCount, 2);
  check("varsayılan (açık): bugünkü ilaç sayısı gider", p.todayCount, 2);
  h.app.close();

  // 2) Gizlilik KAPALI: mevcut görünüm korunur
  h = harness({ notificationPrivacy: false });
  await tick();
  p = h.last();
  check("kapalı: payload privacy=false", p.privacy, false);
  check("kapalı: ilaç adları ve stok gider", p.medicines.map(m => m.name + "|" + m.stockLabel), ["Prograf 1 mg|28 kapsül", "Ecopirin 100 mg|10 tablet"]);
  check("kapalı: bugünkü ilaçlar adlarıyla gider", p.todayItems.map(t => t.name.split(" · ")[0]), ["Prograf 1 mg", "Ecopirin 100 mg"]);
  h.app.close();

  // 3) Açıkken kapatma ve kapalıyken açma (uygulama içi ayar kaydı)
  h = harness({ notificationPrivacy: true });
  await tick();
  const toggle = value => {
    h.app.document.getElementById("settingsDialog").open = true;
    h.app.document.getElementById("settingPrivacy").checked = value;
    h.app.document.getElementById("applySettings").click();
  };
  toggle(false);
  await tick();
  check("açık→kapalı: hemen ad/stok görünür", h.last().privacy === false && h.last().medicines.length === 2, true);
  toggle(true);
  await tick();
  check("kapalı→açık: hemen adlar gizlenir", h.last().privacy === true && !hasSecret(h.last()), true);
  check("kapalı→açık: sayılar korunur", [h.last().medicineCount, h.last().todayCount], [2, 2]);
  h.app.close();

  // 4) Uygulama yeniden başlatıldığında gizlilik doğru aktarılır
  h = harness({ notificationPrivacy: true });
  await tick();
  check("yeniden açılış (açık): privacy=true", h.last().privacy, true);
  h.app.close();
  h = harness({ notificationPrivacy: false });
  await tick();
  check("yeniden açılış (kapalı): privacy=false ve adlar gider", h.last().privacy === false && h.last().medicines.length === 2, true);
  h.app.close();

  // 5) Başka sekmede ayar değişince widget güncellenir
  h = harness({ notificationPrivacy: false });
  await tick();
  const before = h.syncCalls.length;
  h.app.window.localStorage.setItem(SETTINGS_STORE, JSON.stringify({ notificationPrivacy: true }));
  h.app.window.dispatchEvent(new h.app.window.StorageEvent("storage", { key: SETTINGS_STORE, newValue: "{}" }));
  await tick();
  check("sekmeler arası ayar değişimi widget'ı günceller", h.syncCalls.length > before && h.last().privacy === true && !hasSecret(h.last()), true);
  h.app.close();

  // 6) Boş liste: gizlilik açıkken de boş durum (sayılar 0)
  h = harness({ notificationPrivacy: true }, { records: [], storage: { [REMINDER_STORE]: [] } });
  await tick();
  check("boş liste: sayılar 0", [h.last().medicineCount, h.last().todayCount], [0, 0]);
  h.app.close();

  // 7) Android kaynakları: gizlilik koruması ve loglar
  const dir = path.join(__dirname, "..", "android/app/src/main/java/com/ozzkkk/ilactakip/widget");
  const read = name => fs.readFileSync(path.join(dir, name), "utf8");
  const bridge = read("WidgetBridgePlugin.kt");
  const store = read("WidgetDataStore.kt");
  const provider = read("MedicineWidgetProvider.kt");
  check("köprü gizlilikte ad listelerini boşaltır", /if \(privacy\) JSONArray\(\) else/.test(bridge) && /call\.getBoolean\("privacy"\) \?: true/.test(bridge), true);
  check("köprü gizlilik anahtarını ve sayıları saklar", /put\("privacy", privacy\)/.test(bridge) && /put\("medicineCount"/.test(bridge), true);
  check("depo eksik gizlilik anahtarında güvenli varsayılan (gizli) kullanır", /optBoolean\("privacy", true\)/.test(store), true);
  check("sağlayıcı gizlilikte ad/stok yerine genel metin gösterir", /Ad ve stok bilgileri gizli/.test(provider) && /Planlı ilaç adları gizli/.test(provider) && /if \(privacy\)/.test(provider), true);
  check("sayılar yalnızca bölüm başlıklarında (üst satır tekrarı yok)", /"Bugün \(\$\{?todayCount\}?\)"/.test(provider) || provider.includes('"Bugün ($todayCount)"'), true);
  check("uzun listelerde kalan kayıt sayısı gösterilir", /\+\$\{total - showCount\} daha/.test(provider), true);
  const widgetLayout = fs.readFileSync(path.join(__dirname, "..", "android/app/src/main/res/layout/widget_medicine_summary.xml"), "utf8");
  check("düzen içeriği dikey ortalar (alt boşluk azaltıldı)", /android:gravity="center_vertical"/.test(widgetLayout), true);
  check("üst sayı satırı varsayılan olarak gizli", /widgetSubtitle[\s\S]*?android:visibility="gone"/.test(widgetLayout), true);
  check("widget kaynaklarında log çağrısı yok (ad sızıntısı yok)", [bridge, store, provider].some(src => /\bLog\.|println\(/.test(src)), false);
  // Eski kayıt temizliği: okuma sırasında kalıcı depoya geri yazılır, hassas dizi kalmaz
  const policy = read("WidgetSnapshotPolicy.kt");
  const policyTest = fs.readFileSync(path.join(__dirname, "..", "android/app/src/test/java/com/ozzkkk/ilactakip/widget/WidgetSnapshotPolicyTest.kt"), "utf8");
  check("eski kayıt: privacy anahtarı yoksa gizlilik açık kabul edilir", /privacy = input\.privacyKey \?: true/.test(policy), true);
  check("okuma temizlenmiş kaydı kalıcı depoya geri yazar", /putString\(KEY_SNAPSHOT, sanitizedRaw\)/.test(store), true);
  check("yazma başarısızsa hassas kayıt silinir", /if \(!saved\) prefs\.edit\(\)\.remove\(KEY_SNAPSHOT\)/.test(store), true);
  check("bozuk JSON kalıcı depodan silinir", /catch \(_: Exception\) \{\s*prefs\.edit\(\)\.remove\(KEY_SNAPSHOT\)/.test(store), true);
  check("gizlilikte diziler sanitize ile boşaltılır", /put\("medicines", if \(plan\.keepLists\) medicines else JSONArray\(\)\)/.test(store), true);
  check("JVM birim testleri eski kayıt ve gizlilik durumlarını kapsar", /privacyKey = null|null, null, 4, 1/.test(policyTest) && /privacyFalseKeepsNormalDataAndLists/.test(policyTest) && /privacyTrueWithLeakedListsKeepsExistingCountSummary/.test(policyTest), true);
  const ci = fs.readFileSync(path.join(__dirname, "..", ".github/workflows/android.yml"), "utf8");
  check("CI Android birim testlerini çalıştırır", /testDebugUnitTest/.test(ci), true);
  check("CI APK'da widget receiver/provider/layout/dex paketlemesini doğrular", /dump xmltree --file AndroidManifest\.xml[\s\S]*MedicineWidgetProvider/.test(ci) && /xml\/medicine_widget_info/.test(ci), true);

  const failed = results.filter(ok => !ok).length;
  if (failed) {
    console.log("\n" + failed + " kontrol başarısız");
    process.exit(1);
  }
  console.log("\nTüm " + results.length + " kontrol geçti");
  process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
