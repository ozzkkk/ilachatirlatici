// Tur 36: ertelenen dozlar görünür ve elle kapatılabilir; kullanım geçmişi kart düzeni
// ve "Aldım" düğmesinin renk kuralı.
//   • Alarm ertelendi → doz "Alınmadı" listesine düşer, listeden "Aldım" ile işaretlenir,
//     çalan alarm (varsa) kapanır.
//   • Hatırlatıcı menüsünde ertelenen alarm görünür: "Ertelendi · 13:05'te tekrar çalacak"
//     + "Kullandım" düğmesi. "Yaklaşan" bölümü kaldırıldı (Aktif · Kapalı).
//   • Kullanım geçmişi: bugünün dozları / ilaç bazında uyum / son kayıtlar kart olarak;
//     "Aldım" alındıysa yeşil, vakti geçmişse kırmızı, vakti gelmemişse beyaz.
//
//   npm install && node test/snooze-take.test.cjs
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}
const tick = (ms = 80) => new Promise(resolve => setTimeout(resolve, ms));
const css = require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "styles.css"), "utf8");
const REMINDER_STORE = "ilac-takip-reminders-v1";
const REMINDER_LOG_STORE = "ilac-takip-reminder-log-v1";
const NOW = [2026, 12, 24, 12, 0]; // 24.12.2026 12:00

const reminder = overrides => ({
  id: "r1", kind: "medicine", title: "", medicineId: "m1", repeat: "daily", time: "09:00",
  weekday: 4, dayOfMonth: 1, startDate: "2026-12-01", endDate: "", enabled: true,
  createdAt: new Date(2026, 11, 20, 8, 0).getTime(), ...overrides
});

(async () => {
  // ======================================================================
  // 1) Ertelenen doz "Alınmadı" listesinde + listeden "Aldım"
  // ======================================================================
  const stopCalls = [];
  const app = createApp({
    when: NOW,
    records: [
      medicine({ id: "m1", name: "Parol 500 mg", stock: 30, dailyUse: 2 }),
      medicine({ id: "m2", name: "Majezik 100 mg", stock: 10, dailyUse: 1 }),
      medicine({ id: "m3", name: "Nexivol 5 mg", stock: 20, dailyUse: 1 })
    ],
    storage: {
      [REMINDER_STORE]: [
        reminder({ id: "r1", medicineId: "m1", time: "09:00" }),
        reminder({ id: "r2", medicineId: "m2", time: "18:00" }),
        reminder({ id: "r3", medicineId: "m3", time: "08:00" })
      ],
      [REMINDER_LOG_STORE]: {
        // 09:00 ertelendi (13:05'te tekrar), 08:00 atlandı, 18:00 henüz gelmedi
        "r1|2026-12-24T09:00": { state: "snoozed", snooze: 1, nextAt: Date.parse("2026-12-24T12:05:00"), due: "2026-12-24T09:00:00.000Z", at: Date.parse("2026-12-24T09:01:00") },
        "r3|2026-12-24T08:00": { state: "skipped", at: Date.parse("2026-12-24T08:30:00") }
      }
    },
    stub: window => {
      window.console.warn = () => {};
      window.Capacitor = {
        isNativePlatform: () => true,
        Plugins: {
          FullScreenAlarm: {
            schedule: async payload => ({ count: payload.alarms.length, exact: true }),
            cancelAll: async () => ({}),
            consumeActions: async () => ({ actions: [] }),
            ringing: async () => ({ ringing: true, id: "r1|2026-12-24T09:00", title: "İlaç zamanı · Parol 500 mg", body: "09:00", queue: 0 }),
            stop: async payload => { stopCalls.push(payload.action); return { ringing: false }; }
          }
        }
      };
    }
  });
  await tick(150);
  const doc = app.document;
  const $ = id => doc.getElementById(id);
  const tiles = () => [...doc.querySelectorAll(".today-stat")];
  const panel = () => $("todayStatPanel");
  const logOf = () => JSON.parse(app.window.localStorage.getItem(REMINDER_LOG_STORE) || "{}");

  check("ertelenen doz Alınmadı sayılır", [tiles()[0].querySelector("strong").textContent,
    tiles()[1].querySelector("strong").textContent, tiles()[2].querySelector("strong").textContent],
    ["0", "1", "2"]);

  tiles()[2].click();
  await tick(60);
  check("Alınmadı listesi ertelenen + atlanan", [panel().querySelector(".today-stat-panel-title").textContent,
    [...panel().querySelectorAll(".today-stat-row")].map(row => [row.querySelector(".today-stat-row-time").textContent,
      row.querySelector(".today-stat-row-name").textContent])],
    ["Alınmayan ilaçlar · 2 doz", [["08:00", "Nexivol 5 mg"], ["09:00", "Parol 500 mg"]]]);
  check("her satırda Aldım düğmesi", [...panel().querySelectorAll(".today-stat-row-take")].length, 2);

  // 09:00 (ertelenen) satırından "Aldım"
  const takeButton = [...panel().querySelectorAll(".today-stat-row")].find(row => /Parol/.test(row.textContent))
    .querySelector(".today-stat-row-take");
  takeButton.click();
  await tick(200);
  check("doz alındı olarak yazıldı", logOf()["r1|2026-12-24T09:00"].state, "taken");
  check("çalan alarm kapatıldı", stopCalls, ["taken"]);
  check("alınan satır Alınmadı listesinden çıktı", [...panel().querySelectorAll(".today-stat-row")].map(item => item.textContent),
    ["08:00Nexivol 5 mgAlındı"].map(text => panel().querySelector(".today-stat-row").textContent));
  tiles()[0].click();
  await tick(60);
  check("Alınan listesinde Alındı etiketi", (() => {
    const row = [...panel().querySelectorAll(".today-stat-row")].find(item => /Parol/.test(item.textContent));
    return [row.querySelector(".today-stat-row-take"), row.querySelector(".today-stat-row-done").textContent];
  })(), [null, "Alındı"]);
  check("sayaçlar güncellendi", [tiles()[0].querySelector("strong").textContent, tiles()[2].querySelector("strong").textContent], ["1", "1"]);
  check("stok düşüldü", app.saved().find(item => item.id === "m1").stock, 28);
  check("konsol hatası yok", app.errors.length, 0);
  app.close();

  // ======================================================================
  // 2) Hatırlatıcı menüsü: ertelenen görünür + "Kullandım"
  // ======================================================================
  const stopCalls2 = [];
  const rApp = createApp({
    when: NOW,
    records: [medicine({ id: "m1", name: "Parol 500 mg", stock: 30, dailyUse: 2 }), medicine({ id: "m2", name: "Majezik 100 mg" })],
    storage: {
      [REMINDER_STORE]: [
        reminder({ id: "r1", time: "09:00" }),
        reminder({ id: "r2", medicineId: "m2", repeat: "weekly", weekday: 6, time: "08:30" }),
        reminder({ id: "r3", time: "21:00", enabled: false })
      ],
      [REMINDER_LOG_STORE]: {
        "r1|2026-12-24T09:00": { state: "snoozed", snooze: 2, nextAt: Date.parse("2026-12-24T12:05:00"), due: "2026-12-24T09:00:00.000Z", at: Date.parse("2026-12-24T09:01:00") }
      }
    },
    stub: window => {
      window.console.warn = () => {};
      window.Capacitor = {
        isNativePlatform: () => true,
        Plugins: {
          FullScreenAlarm: {
            schedule: async payload => ({ count: payload.alarms.length, exact: true }),
            cancelAll: async () => ({}),
            consumeActions: async () => ({ actions: [] }),
            ringing: async () => ({ ringing: true, id: "r1|2026-12-24T09:00", title: "İlaç zamanı", body: "", queue: 0 }),
            stop: async payload => { stopCalls2.push(payload.action); return { ringing: false }; }
          }
        }
      };
    }
  });
  await tick(150);
  const rdoc = rApp.document;
  const r$ = id => rdoc.getElementById(id);
  r$("openReminders").click();
  await tick(60);

  check("bölümler: Aktif · Kapalı (Yaklaşan yok)", [...rdoc.querySelectorAll(".reminder-section")].map(section => section.dataset.section),
    ["active", "off"]);
  const row = () => rdoc.querySelector('.reminder-row[data-id="r1"]');
  check("ertelenen satır açık gelir", row().querySelector(".reminder-details").classList.contains("hidden"), false);
  check("ertelendi künyesi", row().querySelector(".reminder-snooze").textContent,
    "Ertelendi · 12:05’de tekrar çalacak · 2/4");
  check("Kullandım düğmesi görünür", row().querySelector(".reminder-take").classList.contains("hidden"), false);

  row().querySelector(".reminder-take").click();
  await tick(250);
  const rlog = JSON.parse(rApp.window.localStorage.getItem(REMINDER_LOG_STORE) || "{}");
  check("Kullandım dozu kaydetti", rlog["r1|2026-12-24T09:00"].state, "taken");
  check("Kullandım çalan alarmı kapattı", stopCalls2, ["taken"]);
  check("ertelendi künyesi kayboldu", row().querySelector(".reminder-snooze").classList.contains("hidden"), true);
  check("konsol hatası yok (hatırlatıcı)", rApp.errors.length, 0);
  rApp.close();

  // ======================================================================
  // 3) Kullanım geçmişi: kart düzeni + "Aldım" renk kuralı
  // ======================================================================
  // 08:00 alındı · 12:00 atlandı (vakti geçti) · 20:00 henüz gelmedi
  const hApp = createApp({
    when: NOW,
    records: [medicine({ id: "m1", name: "Parol 500 mg", stock: 30, dailyUse: 3 })],
    storage: {
      [REMINDER_STORE]: [
        reminder({ id: "r1", time: "08:00" }),
        reminder({ id: "r2", time: "12:00" }),
        reminder({ id: "r3", time: "20:00" })
      ],
      [REMINDER_LOG_STORE]: {
        "r1|2026-12-24T08:00": { state: "taken", at: Date.parse("2026-12-24T08:02:00") },
        "r2|2026-12-24T12:00": { state: "skipped", at: Date.parse("2026-12-24T12:01:00") }
      }
    },
    stub: window => { window.console.warn = () => {}; }
  });
  await tick(150);
  const hdoc = hApp.document;
  const h$ = id => hdoc.getElementById(id);
  h$("openHistory").click();
  await tick(80);

  const cards = [...hdoc.querySelectorAll("#historyToday .history-dose-card")];
  check("bugünün dozları kart olarak", cards.length, 3);
  check("kart tonları (alındı · geçti · gelecek)", cards.map(card => card.dataset.tone), ["ok", "miss", "wait"]);
  check("Aldım düğmesi metni ve rengi", cards.map(card => {
    const button = card.querySelector(".dose-taken");
    return [button.textContent, button.dataset.tone, button.className];
  }), [["Alındı", "ok", "dose-taken"], ["Aldım", "miss", "dose-taken"], ["Aldım", "wait", "dose-taken"]]);
  check("ilaç bazında uyum kart biçiminde", [hdoc.querySelectorAll("#historyMedicines .history-medicine-row").length,
    Boolean(hdoc.querySelector("#historyMedicines .history-medicine-percent"))], [1, true]);
  check("son kayıtlar kart biçiminde", hdoc.querySelectorAll("#historyLog .history-log-row").length, 2);

  // Tur 37: "Bugünün dozları" ve "Son kayıtlar" kendi içinde kaymaz (ilaç bazında uyum gibi akar).
  const ruleOf = selector => (css.match(new RegExp(selector.replace(/[.#]/g, "\\$&") + "\\{([^}]*)\\}")) || [, ""])[1];
  const todayRule = ruleOf(".history-today");
  const logRule = ruleOf(".history-log");
  check("bugünün dozları kaydırmasız", [/max-height/.test(todayRule), /overflow/.test(todayRule)], [false, false]);
  check("son kayıtlar kaydırmasız", [/max-height/.test(logRule), /overflow/.test(logRule)], [false, false]);
  check("ilaç bazında uyum da kaydırmasız", [/max-height/.test(ruleOf(".history-medicines")), /overflow/.test(ruleOf(".history-medicines"))],
    [false, false]);

  // Vakti gelmemiş dozun "Aldım"ı beyaz kalır (yeşil sınıfı yok), CSS rengi data-tone belirler.
  check("vakti gelmemiş doz beyaz tonda", [cards[2].querySelector(".dose-taken").dataset.tone,
    /dose-taken\[data-tone="wait"\]\{background:#fff/.test(css)], ["wait", true]);
  check("konsol hatası yok (geçmiş)", hApp.errors.length, 0);
  hApp.close();

  const failed = results.filter(ok => !ok).length;
  console.log("\n" + (failed ? failed + " kontrol başarısız" : "Tüm " + results.length + " kontrol geçti"));
  process.exit(failed ? 1 : 0);
})();
