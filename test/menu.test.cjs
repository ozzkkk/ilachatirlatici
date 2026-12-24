// Üst satır menü: İlaç Ekle · Arşivle ▾ (Arşivle / Arşiv) · Hatırlatıcı · Sil
//
//   npm install && node test/menu.test.cjs
const fs = require("node:fs");
const path = require("node:path");
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}

const app = createApp({
  when: [2026, 12, 24, 12, 0],
  records: [medicine(), medicine({ id: "m2", name: "Majezik 100 mg" })]
});
const doc = app.document;
const $ = id => doc.getElementById(id);
const hidden = id => $(id).classList.contains("hidden");
const click = el => el.dispatchEvent(new app.window.MouseEvent("click", { bubbles: true, cancelable: true }));

// --- 1) Üst satırdaki menü sırası ---------------------------------------
const topbar = doc.querySelector(".topbar");
const topItems = [...topbar.querySelectorAll(".toolbar-actions > button, .toolbar-actions > .add-menu-wrap > button")]
  .map(button => button.id);
check("üst satır menü sırası", topItems, ["addMedicine", "archiveAction", "openReminders", "bulkDelete"]);
check("menü üst çubukta (ikinci satır yok)", doc.querySelectorAll(".toolbar").length, 1);
check("eski ayrı araç çubuğu kaldırıldı", doc.querySelector("body > nav.toolbar") === null, true);
check("hatırlatıcı düğmesi menüde", $("openReminders").textContent.trim(), "🔔 Hatırlatıcı");
check("Arşivle açılır menü düğmesi", $("archiveAction").textContent.replace(/\s+/g, " ").trim(), "Arşivle ▾");
check("Sil düğmesi en sonda ve pasif", [$("bulkDelete").disabled, $("bulkDelete").textContent], [true, "Sil"]);

// --- 2) Arşivle açılır menüsünün içeriği --------------------------------
check("arşiv menüsü başta kapalı", hidden("archiveMenu"), true);
check("arşiv menüsü düğmeye bağlı", $("archiveAction").getAttribute("aria-controls"), "archiveMenu");
const archiveMenuItems = [...$("archiveMenu").querySelectorAll("button")].map(button => button.id);
check("arşiv menü öğeleri", archiveMenuItems, ["bulkArchive", "archiveView"]);
check("menü öğesi etiketleri", archiveMenuItems.map(id => $(id).textContent), ["Arşivle", "Arşiv (0)"]);

// --- 3) Açma/kapama -----------------------------------------------------
click($("archiveAction"));
check("Arşivle menüyü açar", hidden("archiveMenu"), false);
check("açıkken aria-expanded", $("archiveAction").getAttribute("aria-expanded"), "true");
click($("archiveAction"));
check("tekrar basınca kapanır", hidden("archiveMenu"), true);
check("kapanınca aria-expanded", $("archiveAction").getAttribute("aria-expanded"), "false");

// Menüler aynı anda açık kalmaz.
click($("addMedicine"));
click($("archiveAction"));
check("ilaç menüsü kapandı", hidden("addMenu"), true);
check("arşiv menüsü açık", hidden("archiveMenu"), false);
click(doc.body);
check("dışarı tıklayınca kapanır", hidden("archiveMenu"), true);

// --- 4) Menüden arşiv görünümüne geçiş ----------------------------------
click($("archiveAction"));
click($("archiveView"));
check("arşiv görünümü açıldı", $("archiveView").textContent, "Aktif");
check("seçim sonrası menü kapandı", hidden("archiveMenu"), true);
check("arşivde liste boş", app.listText().includes("Parol 500 mg"), false);
click($("archiveAction"));
click($("archiveView"));
check("aktif listeye dönüldü", [$("archiveView").textContent, app.listText().includes("Parol 500 mg")], ["Arşiv (0)", true]);

// --- 5) Seçili ilaçları arşivleme menüden -------------------------------
check("seçim yokken arşivle pasif", $("bulkArchive").disabled, true);
// Satırlardaki kutuları işaretle (seçim app.js içinde tutulur).
for (const box of [...doc.querySelectorAll(".medicine-check")]) {
  box.checked = true;
  box.dispatchEvent(new app.window.Event("change", { bubbles: true }));
}
check("seçim sonrası arşivle etkin", $("bulkArchive").disabled, false);
click($("archiveAction"));
click($("bulkArchive"));
check("arşivleme durumu", /2 ilaç arşive kaldırıldı/.test(app.statusText()), true);
check("arşivlemeden sonra menü kapandı", hidden("archiveMenu"), true);
check("arşiv sayacı güncellendi", $("archiveView").textContent, "Arşiv (2)");

// --- 6) Hatırlatıcı düğmesi üst satırdan çalışıyor -----------------------
click($("openReminders"));
check("hatırlatıcı penceresi açıldı", $("reminderDialog").open, true);
check("hatırlatıcı açılırken menüler kapalı", [hidden("addMenu"), hidden("archiveMenu")], [true, true]);
click($("closeReminders"));

// --- 7) Escape menüleri kapatır ----------------------------------------
click($("archiveAction"));
doc.dispatchEvent(new app.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
check("Escape menüyü kapatır", hidden("archiveMenu"), true);
check("konsol hatası yok", app.errors.length, 0);

// --- 8) Güvenli alan: uygulama adı durum çubuğunun altında kalmaz -------
const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
const mainActivity = fs.readFileSync(path.join(__dirname, "..", "android/app/src/main/java/com/ozzkkk/ilactakip/MainActivity.java"), "utf8");
check("güvenli alan değişkeni tanımlı", /--safe-top\s*:\s*env\(safe-area-inset-top/.test(css), true);
check("üst çubuk güvenli alanı kullanıyor", /\.topbar\{[^}]*padding-top:calc\(var\(--safe-top\)/.test(css), true);
check("APK gerçek çentik yüksekliğini CSS'e aktarıyor", /setProperty\('--safe-top'/.test(mainActivity) && /systemBars\(\)/.test(mainActivity), true);

app.close();
const failed = results.filter(ok => !ok).length;
console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
process.exit(failed ? 1 : 0);
