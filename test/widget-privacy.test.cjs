// Android ana ekran widget gizliliği (notificationPrivacy).
// - Gizlilik açıkken ilaç adı ve stok köprüden geçmez; sıradaki doz yalnızca saatle gösterilir.
// - Gizlilik kapalıyken sıradaki dozun adı gösterilir.
// - Ayar değişimi (uygulama içi, yeniden açılış, sekmeler arası) widget'a gecikmeden yansır.
// - Android tarafı gizliliği kalıcı depoda da zorlar; eski şemadaki kayıtlar silinir.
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
const REMINDER_STORE = "ilac-takip-reminders-v1";
const REMINDER_LOG_STORE = "ilac-takip-reminder-log-v1";
const SETTINGS_STORE = "ilac-takip-settings-v1";
const ROOT = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(ROOT, file), "utf8");
const SECRET = ["Prograf", "Ecopirin", "kapsül", "stock", "stockLabel", "\"m1\"", "\"m2\""];

const records = [
  medicine({ id: "m1", name: "Prograf 1 mg", stock: 28, dailyUse: 2, doseUnit: "kapsül" }),
  medicine({ id: "m2", name: "Ecopirin 100 mg", stock: 10, dailyUse: 1, doseUnit: "tablet" })
];
const reminders = [
  { id: "r1", kind: "medicine", medicineId: "m1", repeat: "daily", time: "11:00", startDate: "2026-12-01", enabled: true },
  { id: "r2", kind: "medicine", medicineId: "m2", repeat: "daily", time: "20:00", startDate: "2026-12-01", enabled: true }
];

// Son senkronize özet: bugünün bloğu düz alanlarda (taken/waiting/missed/upcoming),
// tüm gün blokları "days" altında. Sızıntı kontrolü tüm günleri görür.
const todayKey = "2026-12-24";
const flatten = payload => {
  const today = (payload.days || []).find(d => d.day === todayKey) || {taken: 0, waiting: 0, missed: 0, upcoming: []};
  return {privacy: payload.privacy, ...today, days: payload.days};
};

function harness(settings, extra = {}) {
  const syncCalls = [];
  const storage = { [REMINDER_STORE]: extra.reminders || reminders, [REMINDER_LOG_STORE]: {} };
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
  return { app, syncCalls, last: () => flatten(syncCalls[syncCalls.length - 1]) };
}
const leaksSecret = payload => SECRET.some(word => JSON.stringify(payload).includes(word));

(async () => {
  // 1) Gizlilik AÇIK (varsayılan)
  let h = harness(undefined);
  await tick();
  let p = h.last();
  check("varsayılan (açık): privacy=true", p.privacy, true);
  check("varsayılan (açık): doz adları boş", p.upcoming.map(item => item.name), ["", ""]);
  check("varsayılan (açık): ad/stok/kimlik payload'da yok", leaksSecret(p), false);
  check("varsayılan (açık): saatler ve sayılar gider", [p.upcoming.map(item => item.time), p.waiting], [["11:00", "20:00"], 2]);
  h.app.close();

  // 2) Gizlilik KAPALI: sıradaki doz adı gider
  h = harness({ notificationPrivacy: false });
  await tick();
  p = h.last();
  check("kapalı: privacy=false", p.privacy, false);
  check("kapalı: doz adları gider", p.upcoming.map(item => item.name), ["Prograf 1 mg", "Ecopirin 100 mg"]);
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
  check("açık→kapalı: hemen ad görünür", [h.last().privacy, h.last().upcoming[0].name], [false, "Prograf 1 mg"]);
  toggle(true);
  await tick();
  check("kapalı→açık: hemen adlar gizlenir", [h.last().privacy, leaksSecret(h.last())], [true, false]);
  check("kapalı→açık: sayılar korunur", [h.last().taken, h.last().waiting, h.last().missed], [0, 2, 0]);
  h.app.close();

  // 4) Uygulama yeniden başlatıldığında gizlilik doğru aktarılır
  h = harness({ notificationPrivacy: true });
  await tick();
  check("yeniden açılış (açık): privacy=true ve ad yok", [h.last().privacy, leaksSecret(h.last())], [true, false]);
  h.app.close();
  h = harness({ notificationPrivacy: false });
  await tick();
  check("yeniden açılış (kapalı): privacy=false ve ad var", [h.last().privacy, h.last().upcoming[0].name], [false, "Prograf 1 mg"]);
  h.app.close();

  // 5) Başka sekmede ayar değişince widget güncellenir
  h = harness({ notificationPrivacy: false });
  await tick();
  const before = h.syncCalls.length;
  h.app.window.localStorage.setItem(SETTINGS_STORE, JSON.stringify({ notificationPrivacy: true }));
  h.app.window.dispatchEvent(new h.app.window.StorageEvent("storage", { key: SETTINGS_STORE, newValue: "{}" }));
  await tick();
  check("sekmeler arası ayar değişimi widget'ı günceller", h.syncCalls.length > before && h.last().privacy === true && !leaksSecret(h.last()), true);
  h.app.close();

  // 6) Boş liste: gizlilik açıkken de sayılar 0, liste boş
  h = harness({ notificationPrivacy: true }, { reminders: [], records: [] });
  await tick();
  check("boş liste: sayılar 0 ve doz yok", [h.last().taken, h.last().waiting, h.last().missed, h.last().upcoming], [0, 0, 0, []]);
  h.app.close();

  // 7) Android: gizliliği kalıcı depoda ve köprüde zorlayan kurallar
  const dir = "android/app/src/main/java/com/ozzkkk/ilactakip/widget/";
  const bridge = read(dir + "WidgetBridgePlugin.kt");
  const store = read(dir + "WidgetDataStore.kt");
  const policy = read(dir + "WidgetSnapshotPolicy.kt");
  const provider = read(dir + "MedicineWidgetProvider.kt");
  check("köprü gizlilik anahtarını ve şemayı yazar", /put\("privacy", call\.getBoolean\("privacy"\) \?: true\)/.test(bridge) && /WidgetSnapshotPolicy\.SCHEMA_VERSION/.test(bridge), true);
  check("depo gizlilikte doz adlarını kalıcı depoya yazmaz", /val name = if \(privacy\) "" else/.test(store), true);
  check("depo eksik gizlilik anahtarında güvenli varsayılan (açık)", /privacyOf\(snapshot\.opt\("privacy"\) as\? Boolean\)/.test(store) && /privacyKey \?: true/.test(policy), true);
  check("eski şemadaki kayıt okunmaz ve silinir", /if \(clean == null\) \{\s*prefs\.edit\(\)\.remove\(KEY_SNAPSHOT\)/.test(store), true);
  check("sağlayıcı gizlilikte ad yerine 'Adı gizli' gösterir", /privacy -> "Adı gizli"/.test(provider) && /if \(privacy\)|privacy -> /.test(provider), true);
  check("sağlayıcı stok bilgisini göstermez", /stock/i.test(provider), false);
  check("widget kaynaklarında log çağrısı yok", [bridge, store, policy, provider].some(src => /\bLog\.|println\(/.test(src)), false);

  const failed = results.filter(ok => !ok).length;
  if (failed) {
    console.log("\n" + failed + " kontrol başarısız");
    process.exit(1);
  }
  console.log("\nTüm " + results.length + " kontrol geçti");
  process.exit(0);
})().catch(error => { console.error(error); process.exit(1); });
