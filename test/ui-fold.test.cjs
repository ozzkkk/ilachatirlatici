// Tur 34: katlanır hatırlatıcı listesi (#67 / #65), ilaç detay sayfası (#68) ve
// doz miktarı (#69).
//   • Liste: satır kapalıyken tek satır; dokununca sıradaki saat + doz + işlemler açılır.
//   • Bölümler: Bugün · Yaklaşan · Kapalı (varsayılan olarak "Kapalı" kapalı).
//   • Üst uyarı bandı tek satırda kalır, "Tümü" ile açılır.
//   • Karta dokunmak ilaç detay sayfasını açar; ⌄ düğmesi hızlı işlemleri açar.
//   • Tur 40 (#84): "Günlük kullanım" ile "Bir kullanımda (doz)" tek alanda birleştirildi;
//     doz metni günlük kullanım + birimden okunur ("Günlük 2 tablet"), doseAmount emekli.
//
//   npm install && node test/ui-fold.test.cjs
const fs = require("node:fs");
const path = require("node:path");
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
const NOW = [2026, 12, 24, 12, 0]; // 24.12.2026 Perşembe 12:00

const reminder = overrides => ({
  id: "r1", kind: "medicine", title: "", medicineId: "m1", repeat: "daily", time: "09:00",
  weekday: 4, dayOfMonth: 1, startDate: "2026-12-01", endDate: "", enabled: true,
  createdAt: new Date(2026, 11, 20, 8, 0).getTime(), ...overrides
});

(async () => {
  // ======================================================================
  // 1) Katlanır liste + bölümler (#67 / #65)
  // ======================================================================
  const app = createApp({
    when: NOW,
    records: [
      medicine({ id: "m1", name: "Parol 500 mg", stock: 30, dailyUse: 2, doseUnit: "tablet" }),
      medicine({ id: "m2", name: "Majezik 100 mg", stock: 10, dailyUse: 1 })
    ],
    storage: {
      [REMINDER_STORE]: [
        reminder({ id: "r1", time: "09:00" }),                              // bugün
        reminder({ id: "r2", medicineId: "m2", time: "15:00" }),             // bugün
        reminder({ id: "r3", repeat: "weekly", weekday: 6, time: "08:30" }), // yaklaşan (cumartesi)
        reminder({ id: "r4", time: "21:00", enabled: false })                // kapalı
      ]
    },
    stub: window => { window.console.warn = () => {}; }
  });
  await tick();
  const doc = app.document;
  const $ = id => doc.getElementById(id);
  $("openReminders").click();

  const sections = [...doc.querySelectorAll(".reminder-section")];
  // Tur 36: "Yaklaşan" bölümü kaldırıldı → Aktif · Kapalı
  check("bölümler: Aktif · Kapalı", sections.map(s => s.dataset.section), ["active", "off"]);
  check("bölüm adları + sayıları", sections.map(s => [s.querySelector(".reminder-section-name").textContent,
    s.querySelector(".reminder-section-count").textContent]), [["Aktif", "3"], ["Kapalı", "1"]]);
  check("varsayılan açık bölümler", sections.map(s => [s.querySelector(".reminder-section-head").getAttribute("aria-expanded"),
    s.querySelector(".reminder-section-body").classList.contains("hidden")]),
    [["true", false], ["false", true]]);
  check("kapalı bölümün satırı DOM'da duruyor", doc.querySelectorAll("#reminderList .reminder-row").length, 4);

  // Satır kapalıyken tek satır: ayrıntılar gizli
  const row = () => doc.querySelector('.reminder-row[data-id="r1"]');
  check("satır başta kapalı", [row().querySelector(".reminder-details").classList.contains("hidden"),
    row().querySelector(".reminder-head").getAttribute("aria-expanded")], [true, "false"]);
  check("kapalı satırda ad + saat + tekrar", [row().querySelector("strong").textContent,
    row().querySelector(".reminder-time b").textContent, row().querySelector(".reminder-repeat").textContent],
    ["İlaç · Parol 500 mg", "09:00", "Günlük · Her gün"]);
  check("satırda ⋮ düğmesi var, ok yok", [Boolean(row().querySelector(".reminder-kebab")), Boolean(row().querySelector(".reminder-chevron"))], [true, false]);
  check("menü başta kapalı", [row().querySelector(".reminder-menu").classList.contains("hidden"),
    row().querySelector(".reminder-kebab").getAttribute("aria-expanded")], [true, "false"]);

  row().querySelector(".reminder-head").click();
  await tick(30);
  check("dokununca ayrıntılar açıldı", [row().querySelector(".reminder-details").classList.contains("hidden"),
    row().querySelector(".reminder-head").getAttribute("aria-expanded")], [false, "true"]);
  // Bugünün 09:00'u geçtiği için sıradaki tekrar yarındır.
  check("açık satırda sıradaki saat", row().querySelector(".reminder-next").textContent, "Sıradaki: 25.12.2026 09:00");
  check("açık satırda yalnız Kullandım düğmesi", [...row().querySelectorAll(".reminder-actions button")].map(b => b.className.split(" ")[0]),
    ["reminder-take"]);
  check("⋮ menü öğeleri ve etiketler", [...row().querySelectorAll(".reminder-menu button")].map(b => [...b.classList].find(c => c.startsWith("menu-") && c !== "menu-item")),
    ["menu-toggle", "menu-edit", "menu-delete"]);
  check("menüde Kapat/Aç etiketi", row().querySelector(".menu-toggle").textContent, "Kapat");
  // Saati (09:00) geçtiği için "Kullandım" görünür: ertelenen/geciken doz elle kapatılabilir.
  check("saati geçmiş dozda Kullandım görünür", row().querySelector(".reminder-take").classList.contains("hidden"), false);
  // #69: doz miktarı ilaç kaydından gelir, yoksa chip hiç çizilmez
  check("doz chip'i kayıttan", [row().querySelector(".reminder-dose").textContent,
    row().querySelector(".reminder-dose").classList.contains("hidden")], ["Günlük 2 tablet", false]);
  const row2 = doc.querySelector('.reminder-row[data-id="r2"]');
  // Tur 40: doz metni günlük kullanımdan gelir — günlük kullanımı olan her ilaçta chip çizilir.
  check("chip günlük kullanımdan", [row2.querySelector(".reminder-dose").classList.contains("hidden"),
    row2.querySelector(".reminder-dose").textContent], [false, "Günlük 1 tablet"]);

  // Bölüm başlığı katlar/açar
  const offSection = sections[1]; // Aktif · Kapalı
  offSection.querySelector(".reminder-section-head").click();
  check("kapalı bölüm açıldı", offSection.querySelector(".reminder-section-body").classList.contains("hidden"), false);
  offSection.querySelector(".reminder-section-head").click();
  check("bölüm yeniden katlandı", offSection.querySelector(".reminder-section-body").classList.contains("hidden"), true);

  // Satır kapat → ayrıntılar gizlenir
  row().querySelector(".reminder-head").click();
  check("satır yeniden katlandı", row().querySelector(".reminder-details").classList.contains("hidden"), true);

  // Tur 41 (#86): ⋮ menü davranışı — aç/kapa, tek menü, Escape ile kapanma
  row().querySelector(".reminder-kebab").click();
  check("⋮ menü açılır", [row().querySelector(".reminder-menu").classList.contains("hidden"),
    row().querySelector(".reminder-kebab").getAttribute("aria-expanded")], [false, "true"]);
  doc.dispatchEvent(new app.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  check("Escape ⋮ menüyü kapatır", [row().querySelector(".reminder-menu").classList.contains("hidden"),
    row().querySelector(".reminder-kebab").getAttribute("aria-expanded")], [true, "false"]);
  const beforeDelete = doc.querySelectorAll(".reminder-row").length;
  // r3 silinir: banner uyarılarına dahil değil, sonraki bandı testleri etkilenmez.
  const row3 = doc.querySelector('.reminder-row[data-id="r3"]');
  row3.querySelector(".reminder-kebab").click();
  row3.querySelector(".menu-delete").click();
  check("menüden Sil onay sorar ve siler", doc.querySelectorAll(".reminder-row").length, beforeDelete - 1);
  check("silme durum metni", $("status").textContent, "Hatırlatıcı silindi.");

  // Üst uyarı bandı tek satırda kalır (#65)
  const log = {};
  log["r1|2026-12-24T09:00"] = { state: "skipped", at: Date.now() };
  log["r2|2026-12-24T09:00"] = { state: "skipped", at: Date.now() };
  app.window.localStorage.setItem(REMINDER_LOG_STORE, JSON.stringify(log));
  $("closeReminders").click();
  doc.dispatchEvent(new app.window.Event("visibilitychange"));
  await tick(120);
  const banner = $("reminderBanner");
  check("uyarı bandı görünür ve tek satır", [banner.classList.contains("hidden"),
    banner.querySelector(".reminder-banner-text").classList.contains("clamp")], [false, true]);
  check("birden çok uyarıda “Tümü” düğmesi", banner.querySelector(".reminder-banner-more").textContent, "Tümü");
  banner.querySelector(".reminder-banner-more").click();
  check("“Tümü” bandı açar", [banner.querySelector(".reminder-banner-text").classList.contains("clamp"),
    banner.querySelector(".reminder-banner-more").getAttribute("aria-expanded")], [false, "true"]);
  banner.querySelector(".reminder-banner-more").click();
  check("“Kısa” yeniden katlar", banner.querySelector(".reminder-banner-text").classList.contains("clamp"), true);
  check("son düğme yine “Gizle”", banner.querySelector("button.secondary:last-child").textContent, "Gizle");
  app.close();

  // ======================================================================
  // 2) İlaç detay sayfası (#68)
  // ======================================================================
  const det = createApp({
    when: NOW,
    records: [medicine({ id: "m1", name: "Parol 500 mg", stock: 30, dailyUse: 2, doseUnit: "kapsül" })],
    storage: {
      [REMINDER_STORE]: [reminder({ id: "r1", time: "09:00" })],
      [REMINDER_LOG_STORE]: {
        "r1|2026-12-23T09:00": { state: "taken", at: Date.parse("2026-12-23T09:02:00") },
        "r1|2026-12-22T09:00": { state: "skipped", at: Date.parse("2026-12-22T09:30:00") }
      }
    },
    stub: window => { window.console.warn = () => {}; }
  });
  await tick();
  const ddoc = det.document;
  const d$ = id => ddoc.getElementById(id);
  const detail = d$("medicineDetailDialog");
  const firstRow = ddoc.querySelector(".medicine-row");

  check("detay başta kapalı", detail.open, false);
  firstRow.querySelector(".row-head").click();
  await tick(40);
  check("karta dokununca detay açıldı", [detail.open, d$("medicineDetailTitle").textContent], [true, "Parol 500 mg"]);
  check("detayda doz miktarı", ddoc.querySelector(".md-dose").textContent, "Günlük 2 kapsül");
  check("detay hücreleri", [...ddoc.querySelectorAll(".md-cell .md-label")].map(n => n.textContent),
    ["Mevcut miktar", "Günlük kullanım", "Kalan süre", "Reçete tarihi", "Doz bitiş tarihi", "Stok bitişi (tahmini)"]);
  check("detay hatırlatıcı satırı", [ddoc.querySelector(".md-reminder-clock").textContent,
    /Günlük/.test(ddoc.querySelector(".md-reminder-text").textContent)], ["09:00", true]);
  check("detay son kullanımlar (en yeni önce)", [...ddoc.querySelectorAll(".md-log")].map(n => [
    n.querySelector(".md-log-state").textContent, /23\.12\.2026/.test(n.querySelector(".md-log-when").textContent)]),
    [["Alındı", true], ["Atlandı", false]]);
  check("detay işlem düğmeleri", [...ddoc.querySelectorAll(".md-actions button")].map(b => b.className.split(" ")[0]),
    ["primary", "secondary", "secondary"]);

  // ⋮ düğmesi hızlı işlemleri açar, detayı açmaz
  detail.close();
  firstRow.querySelector(".kebab").click();
  await tick(40);
  check("⋮ hızlı işlemleri açar", [detail.open, firstRow.querySelector(".medicine-menu").classList.contains("hidden")], [false, false]);

  // Seçim kutusu ne detayı ne işlemleri açar
  const check1 = firstRow.querySelector(".medicine-check");
  check1.checked = true;
  check1.dispatchEvent(new det.window.Event("change", { bubbles: true }));
  await tick(40);
  check("seçim kutusu detay açmaz", detail.open, false);

  // Klavye: başlık gerçek bir düğme (Enter/Space ile aynı akış)
  const titleButton = ddoc.querySelector(".medicine-row .medicine-title");
  check("kart başlığı düğme (klavye erişimi)", [titleButton.tagName, titleButton.getAttribute("aria-label")],
    ["BUTTON", "Parol 500 mg ayrıntıları"]);
  titleButton.click();
  await tick(40);
  check("başlık düğmesi detayı açar", detail.open, true);

  // Detaydan düzenlemeye geçiş
  ddoc.querySelector(".md-edit").click();
  await tick(40);
  check("detaydan düzenle", [detail.open, d$("medicineDialog").open,
    d$("medicineForm").elements.name.value], [false, true, "Parol 500 mg"]);
  d$("cancelMedicine").click();

  // Detaydan hatırlatıcılar sayfasına geçiş
  firstRow.querySelector(".row-head").click();
  await tick(40);
  ddoc.querySelector(".md-reminders-open").click();
  await tick(60);
  check("detaydan hatırlatıcılara geçiş", [detail.open, d$("reminderDialog").open], [false, true]);
  check("konsol hatası yok", det.errors.length, 0);
  det.close();

  // ======================================================================
  // 3) Doz miktarı (#69): form → kayıt → alarm metni
  // ======================================================================
  // Tur 40 (#84) kaynak sözleşmeleri: iki alan tek satırda birleşti, doseAmount emekli.
  const htmlSrc = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  const appSrc = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
  check("formda tek doz alanı", [/Günlük kullanım \(doz\)<\/label>/.test(htmlSrc),
    /id="doseAmount"/.test(htmlSrc), /id="dailyUse" name="dailyUse"/.test(htmlSrc)], [true, false, true]);
  check("doz metni günlük kullanımdan okunur", [/function doseText\(medicine\) \{[\s\S]{0,180}Number\(medicine\.dailyUse\)/.test(appSrc),
    /"Günlük: " \+ dose/.test(appSrc), /"Bir kullanımda: "/.test(appSrc), /"Bir kullanımda " \+ dose/.test(appSrc)],
    [true, true, false, false]);

  // 3a) Uygulama içi alarm penceresi dozu gösterir (yerel köprü yok: pencere JS'te açılır).
  const plain = createApp({
    when: NOW,
    records: [medicine({ id: "m1", name: "Parol 500 mg", stock: 30, dailyUse: 2, doseUnit: "tablet" })],
    storage: { [REMINDER_STORE]: [reminder({ id: "r1", time: "11:00" })] },
    stub: window => { window.console.warn = () => {}; }
  });
  await tick(60);
  const pdoc2 = plain.document;
  pdoc2.dispatchEvent(new plain.window.Event("visibilitychange"));
  await tick(200);
  check("alarm penceresi açıldı", pdoc2.getElementById("alarmDialog").open, true);
  check("alarm penceresinde doz", [pdoc2.getElementById("alarmDose").textContent,
    pdoc2.getElementById("alarmDose").classList.contains("hidden")], ["Günlük: 2 tablet", false]);
  check("ilaç adı ayrı satırda kalır", pdoc2.getElementById("alarmName").textContent, "Parol 500 mg");
  check("konsol hatası yok (pencere)", plain.errors.length, 0);
  plain.close();

  // 3b) Kayıtta doz yoksa alarm metni değişmez; formdan girilince gövdeye eklenir.
  const buffer = { alarms: [] };
  const dose = createApp({
    when: NOW,
    records: [medicine({ id: "m1", name: "Parol 500 mg", stock: 30, dailyUse: 2 })],
    storage: {
      [REMINDER_STORE]: [reminder({ id: "r1", time: "11:00" })],
      "ilac-takip-settings-v1": { notificationPrivacy: false }
    },
    stub: window => {
      window.console.warn = () => {};
      window.Capacitor = {
        isNativePlatform: () => true,
        Plugins: {
          FullScreenAlarm: {
            schedule: async payload => { buffer.alarms = payload.alarms; return { count: payload.alarms.length, exact: true }; },
            cancelAll: async () => ({}),
            consumeActions: async () => ({ actions: [] }),
            ringing: async () => ({ ringing: false, queue: 0 })
          }
        }
      };
    }
  });
  await tick(150);
  const fdoc = dose.document;
  const f$ = id => fdoc.getElementById(id);
  check("ilaç formunda birleşik alan", [Boolean(f$("medicineForm").elements.dailyUse), Boolean(f$("medicineForm").elements.doseUnit), Boolean(f$("medicineForm").elements.doseAmount)], [true, true, false]);
  const alarmOf = () => buffer.alarms.find(item => /r1/.test(item.id)) || {};
  check("birleşik alandan gövde metni", alarmOf().body, "Parol 500 mg · 2 tablet · 11:00");

  fdoc.querySelector(".medicine-row .row-head").click();
  await tick(40);
  fdoc.querySelector(".md-edit").click();
  await tick(40);
  const mform = f$("medicineForm");
  check("birleşik alan kayıttan dolar", mform.elements.dailyUse.value, "2");
  mform.elements.dailyUse.value = "3";
  mform.elements.doseUnit.value = "kapsül";
  mform.dispatchEvent(new dose.window.Event("submit"));
  await tick(150);
  const stored = dose.saved()[0];
  check("kullanım kayda yazıldı", [stored.dailyUse, stored.doseUnit, stored.doseAmount], [3, "kapsül", undefined]);

  fdoc.dispatchEvent(new dose.window.Event("visibilitychange"));
  await tick(250);
  check("tam ekran alarm gövdesi dozlu", alarmOf().body, "Parol 500 mg · 3 kapsül · 11:00");
  check("konsol hatası yok (doz)", dose.errors.length, 0);
  dose.close();

  const failed = results.filter(ok => !ok).length;
  console.log("\n" + (failed ? failed + " kontrol başarısız" : "Tüm " + results.length + " kontrol geçti"));
  process.exit(failed ? 1 : 0);
})();
