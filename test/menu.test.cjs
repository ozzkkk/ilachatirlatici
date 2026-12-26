// Menü yerleşimi (resimdeki taslak): üst çubukta ☰ + logo + "İlaç Takip" + sürüm,
// soldan açılan menü çekmecesi, seçim çubuğu ve sağ alttaki "+" düğmesi
// (Manuel · PDF · Görsel · Karekod).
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
const text = id => $(id).textContent.replace(/\s+/g, " ").trim();

// --- 1) Üst çubuk: ad (en solda) · arama · sıralama ---------------------
const headerIds = [...doc.querySelector(".topbar").children].map(node => node.id || node.className);
// Tur 22: üst çubukta ad + sağda ☰/🏠; çipler satırında yalnızca filtre, arama, sıralama.
check("üst çubukta ad ve düğmeler", headerIds, ["brand", "topbar-actions"]);
check("çipler satırı sırası", [...$("chipsRow").children].map(node => node.id || node.className),
  ["filterChips", "search-wrap chips-search", "sort-control chips-sort"]);
check("arama ve sıralama çiplerin sağında", [...$("chipsRow").children].indexOf($("searchInput").closest("label")),
  [...$("chipsRow").children].length - 2);
check("çipler satırında üç filtre öğesi birlikte", $("chipsRow").querySelectorAll(".filter-chip").length, 4);
check("uygulama adı en solda", doc.querySelector(".topbar").firstElementChild.classList.contains("brand"), true);
check("menü düğmesi üst çubukta", [Boolean(doc.querySelector(".topbar #openMenu")),
  $("openMenu").parentElement.className, doc.querySelectorAll("#chipsRow #openMenu").length], [true, "topbar-actions", 0]);
check("üst çubuk düğme sırası", [...$("openMenu").parentElement.children].map(node => node.id), ["openMenu", "homeButton"]);
check("ana ekran düğmesi menünün sağında", [$("homeButton").previousElementSibling.id, $("homeButton").getAttribute("aria-label")], ["openMenu", "Ana ekran — filtreleri sıfırla"]);
check("menü düğmesi", [text("openMenu"), $("openMenu").getAttribute("aria-expanded")], ["☰", "false"]);

// --- 1b) Ana ekran düğmesi: arama, filtre, sıralama ve arşiv sıfırlanır --
$("searchInput").value = "majezik";
$("searchInput").dispatchEvent(new app.window.Event("input", { bubbles: true }));
check("arama daralttı", doc.querySelectorAll("#medicineList .medicine-row").length, 1);
click([...doc.querySelectorAll("#filterChips .filter-chip")].find(chip => chip.dataset.filter === "urgent"));
check("filtre çipi seçildi", $("filterChips").querySelector(".filter-chip.active").dataset.filter, "urgent");
$("sortMedicines").value = "prescriptionDate";
$("sortMedicines").dispatchEvent(new app.window.Event("change", { bubbles: true }));
click($("homeButton"));
check("ana ekran: arama temizlendi", $("searchInput").value, "");
check("ana ekran: filtre Tümü", $("filterChips").querySelector(".filter-chip.active").dataset.filter, "all");
check("ana ekran: sıralama varsayılan", $("sortMedicines").value, "actualEnd");
check("ana ekran: tüm ilaçlar listelendi", doc.querySelectorAll("#medicineList .medicine-row").length, 2);
check("ana ekran: durum bilgisi", /Ana ekran/.test(text("status")), true);
check("logo ve uygulama adı", [Boolean(doc.querySelector(".brand .brand-logo")), doc.querySelector(".brand").textContent.replace(/\s+/g, " ").trim()], [true, "İlaç Takip"]);
const version = (doc.querySelector('link[rel="manifest"]').getAttribute("href").match(/[?&]v=([^&]+)/) || [])[1];
check("üst çubukta sürüm numarası yok", $("appVersion"), null);
check("arama ve sıralama üst çubuktan kalktı", [Boolean(doc.querySelector(".topbar #searchInput")), Boolean(doc.querySelector(".topbar #sortMedicines"))], [false, false]);
check("arama ve sıralama çipler satırında", [Boolean(doc.querySelector("#chipsRow #searchInput")), Boolean(doc.querySelector("#chipsRow #sortMedicines"))], [true, true]);
check("arama sıralamanın solunda", [...$("chipsRow").children].indexOf($("searchInput").closest(".chips-search"))
  < [...$("chipsRow").children].indexOf($("sortMedicines").closest(".chips-sort")), true);
check("eski üst satır düğmeleri kalktı", [doc.querySelector(".toolbar"), $("archiveAction")], [null, null]);

// --- 2) Menü çekmecesi --------------------------------------------------
check("çekmece başta kapalı", [hidden("sideMenu"), hidden("menuBackdrop")], [true, true]);
click($("openMenu"));
check("☰ çekmeceyi açar", [hidden("sideMenu"), hidden("menuBackdrop")], [false, false]);
check("açıkken aria", [$("openMenu").getAttribute("aria-expanded"), $("sideMenu").getAttribute("aria-hidden")], ["true", "false"]);
const drawerButtons = [...$("sideMenu").querySelectorAll("button")];
check("çekmecede kapat düğmesi ilk sırada", drawerButtons[0].id, "closeMenu");
const drawerItems = drawerButtons.filter(button => button.id !== "closeMenu").map(button => button.id);
const menuLabel = id => $(id).querySelector(".menu-text strong").textContent.trim();
check("çekmece sırası", drawerItems, ["openReminders", "openHistory", "openSettings", "exportBackup", "importBackupButton", "openSnapshots", "exportPdf", "exportCsv", "menuArchive", "archiveView", "contactSupport"]);
check("çekmece etiketleri", drawerItems.map(menuLabel), ["Hatırlatıcı", "Kullanım geçmişi", "Ayarlar", "Yedek indir", "Yedekten geri yükle", "Yedek geçmişi", "PDF olarak dışa aktar", "CSV olarak dışa aktar", "Arşivle", "Arşiv", "İletişim"]);
check("kısayol açıklamaları", [...$("sideMenu").querySelectorAll(".menu-tile .menu-text small")].map(node => node.textContent),
  ["Alarm, tekrar ve saatler", "Uyum yüzdesi ve doz kayıtları", "Tema, kilit, bildirimler"]);
check("menü bölüm başlıkları", [...$("sideMenu").querySelectorAll(".menu-section-title")].map(node => node.textContent),
  ["Kısayollar", "Yedekleme", "Dışa aktarma", "Arşiv"]);
check("simge sprite'ı satır içinde", [$("sideMenu").querySelectorAll("svg use").length > 0, doc.querySelectorAll("svg.icon-sprite symbol").length], [true, 13]);
check("menü altı bilgi notu", /Veriler yalnızca bu cihazda saklanır/.test($("sideMenu").querySelector(".menu-foot-note").textContent), true);
check("arşiv sayacı boşken gizli", [text("archiveCount"), $("archiveCount").classList.contains("hidden")], ["", true]);
check("çekmece özeti: ilaç sayısı ve acil durumu", [text("menuSummary"), $("menuSummary").dataset.tone], ["2 ilaç takipte · acil yok", "ok"]);
check("çekmece özeti düğme değil", [$("menuSummary").tagName.toLowerCase(), $("menuSummary").getAttribute("role")], ["p", null]);
check("çekmecede sürüm var", text("menuVersion"), "v" + version);
check("seçim yokken arşivle pasif", $("menuArchive").disabled, true);

// Maddeye dokunmak çekmeceyi kapatır ve ilgili pencereyi açar.
click($("openSettings"));
check("Ayarlar açıldı", [$("settingsDialog").open, hidden("sideMenu")], [true, true]);
$("settingsDialog").close();
click($("openMenu"));
// Tur 25: sayfa kapalıyken görünmez (Tur 24 hatası: açılışta açık görünüyordu).
check("hatırlatıcı sayfası kapalıyken gizli", app.window.getComputedStyle($("reminderDialog")).display, "none");
click($("openReminders"));
check("Hatırlatıcı açıldı", [$("reminderDialog").open, hidden("sideMenu")], [true, true]);
// Tur 25: ayrı menü sayfası — başlık, sayaç, geri düğmesi ve alt şerit.
check("hatırlatıcı menü sayfası", [$("reminderDialog").classList.contains("page-dialog"),
  text("reminderDialogTitle"), Boolean($("reminderDialog").querySelector(".page-foot #newReminder"))], [true, "Hatırlatıcılar", true]);
check("hatırlatıcı yokken sayaç boş", text("reminderCount"), "");
click($("closeReminders"));
check("geri düğmesi menüyü kapatır", $("reminderDialog").open, false);
click($("openReminders"));
click($("reminderDialog"));

// Dışarı tıklama ve Escape kapatır.
click($("openMenu"));
click($("menuBackdrop"));
check("karartmaya tıklayınca kapanır", hidden("sideMenu"), true);
click($("openMenu"));
doc.dispatchEvent(new app.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
check("Escape çekmeceyi kapatır", hidden("sideMenu"), true);

// --- 3) Sağ alttaki "+" düğmesi -----------------------------------------
check("+ düğmesi sağ altta", [text("addMedicine"), $("addMedicine").className], ["＋", "fab"]);
check("+ menüsü başta kapalı", hidden("addMenu"), true);
click($("addMedicine"));
check("+ menüyü açar", hidden("addMenu"), false);
const addItems = [...$("addMenu").querySelectorAll("button")].map(button => button.id);
check("+ menü sırası", addItems, ["manualAdd", "importDocument", "importImage", "scanBarcode", "addReminder"]);
check("+ menü etiketleri", addItems.map(text), ["Manuel", "PDF", "Görsel", "Karekod", "Hatırlatıcı"]);
check("yay animasyonu açık durumda", [$("addMenu").getAttribute("data-open"), $("addMedicine").getAttribute("aria-expanded")], ["true", "true"]);
check("+ düğmesi açıkken döner", /\.fab\[aria-expanded="true"\]\{transform:rotate\(45deg\)/.test(fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8")), true);
const arcOffsets = addItems.map(id => [$(id).style.getPropertyValue("--dx"), $(id).style.getPropertyValue("--dy")]);
check("seçenekler yay üzerinde konumlandı",
  [arcOffsets.length, arcOffsets.every(([dx, dy]) => /^-?\d+px$/.test(dx) && /^-?\d+px$/.test(dy)),
   arcOffsets.every(([dx, dy]) => Number(dx.replace("px", "")) < 0 && Number(dy.replace("px", "")) < 0)], [5, true, true]);
const arcX = addItems.map(id => Number($(id).style.getPropertyValue("--dx").replace("px", "")));
const arcY = addItems.map(id => Number($(id).style.getPropertyValue("--dy").replace("px", "")));
// Genişlik tahmini app.js ile aynı: etiket uzunluğu × 9 + 32 (jsdom ölçü vermez).
const estimatedWidth = id => String($(id).textContent || "").trim().length * 9 + 32;
const leftEdges = addItems.map(id => arcX[addItems.indexOf(id)] - estimatedWidth(id));
check("sol kenarlar Hatırlatıcı ile hizalı", leftEdges, [-169, -169, -169, -169, -169]);
check("en uzun seçenek (Hatırlatıcı) düğmeye en yakın", Math.max(...arcX) === arcX[4], true);
const gapsY = arcY.slice(1).map((value, index) => arcY[index] - value);
check("dikey boşluklar eşit", gapsY, [56, 56, 56, 56]);
check("üst üste binme yok", Math.min(...gapsY) >= 48, true);
check("en üstteki seçenek Hatırlatıcı", [addItems[addItems.length - 1], Math.min(...arcY) === arcY[arcY.length - 1]], ["addReminder", true]);
check("seçenekler Hatırlatıcı'nın altına sıralanıyor",
  arcY.every((value, index) => index === 0 || value < arcY[index - 1]), true);
check("her seçenek kendi gecikmesiyle açılıyor",
  addItems.map(id => $(id).style.getPropertyValue("--delay")), ["0ms", "45ms", "90ms", "135ms", "180ms"]);
const fabCss = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
check("menü arka planı şeffaf", /\.fab-menu\{[^}]*background:transparent/.test(fabCss) && /\.fab-menu\{[^}]*box-shadow:none/.test(fabCss), true);
check("menü animasyonlu açılıyor", /\.fab-menu button\{[^}]*transition:transform/.test(fabCss) && /data-open="true"\] button\{opacity:1/.test(fabCss), true);
click(doc.body);
check("dışarı tıklayınca + menüsü kapanır", [hidden("addMenu"), $("addMenu").getAttribute("data-open")], [true, null]);

// PDF ve Görsel aynı dosya girişini farklı kabul türleriyle açar.
let inputClicks = 0, lastAccept = "";
$("fileInput").addEventListener("click", () => { inputClicks += 1; lastAccept = $("fileInput").accept; });
click($("addMedicine"));
click($("importDocument"));
check("PDF dosya seçiciyi açar", [inputClicks, lastAccept.includes("application/pdf"), hidden("addMenu")], [1, true, true]);
click($("addMedicine"));
click($("importImage"));
check("Görsel resim seçiciyi açar", [inputClicks, lastAccept], [2, "image/*"]);
check("Manuel form açar", (() => { click($("addMedicine")); click($("manualAdd")); return $("medicineDialog").open; })(), true);
$("medicineDialog").close();

check("+ menüsünde hatırlatıcı penceresi açılır", (() => {
  click($("addMedicine")); click($("addReminder"));
  return [$("reminderDialog").open, hidden("addMenu")];
})(), [true, true]);
$("reminderDialog").close();

// --- 4) Karekod ---------------------------------------------------------
click($("addMedicine"));
click($("scanBarcode"));
check("karekod penceresi açıldı", $("scanDialog").open, true);
check("desteklenmeyen ortamda uyarı", /karekod okumayı desteklemiyor/.test($("scanStatus").textContent), true);
click($("scanManual"));
check("karekod: manuel ekle", [$("scanDialog").open, $("medicineDialog").open], [false, true]);
$("medicineDialog").close();

// --- 5) Seçim çubuğu ----------------------------------------------------
check("seçim çubuğu başta gizli", hidden("selectionBar"), true);
for (const box of [...doc.querySelectorAll(".medicine-check")]) {
  box.checked = true;
  box.dispatchEvent(new app.window.Event("change", { bubbles: true }));
}
check("seçim çubuğu göründü", [hidden("selectionBar"), text("selectionCount")], [false, "2 seçili"]);
check("seçimle menüde arşivle etkin", [$("menuArchive").disabled, text("menuArchiveHint")], [false, "2 ilaç seçili"]);
click($("bulkArchive"));
check("arşivleme durumu", /2 ilaç arşive kaldırıldı/.test(app.statusText()), true);
check("arşiv sonrası çubuk kapandı", [hidden("selectionBar"), text("archiveViewLabel"), text("archiveCount")], [true, "Arşiv", "2"]);

// Arşiv görünümüne geçip arşivdeki ilaçları seçelim.
click($("openMenu"));
click($("archiveView"));
check("arşiv görünümü", [text("archiveViewLabel"), text("archiveCount")], ["Aktif ilaçlar", ""]);
check("arşiv görünümünde menüde Geri al", [text("menuArchiveLabel"), text("menuArchiveHint")], ["Geri al", "Seçili ilaçları arşivden çıkar"]);
$("selectAll").click();
check("tümünü seç çubuğu açar", [hidden("selectionBar"), text("selectionCount")], [false, "2 seçili"]);
click($("clearSelection"));
check("Vazgeç seçimi temizler", [hidden("selectionBar"), $("selectAll").checked], [true, false]);

// --- 5c) Tur 20: tümünü seç kutusu aç/kapa ------------------------------
$("selectAll").click();
check("kutu: hepsi seçildi", [doc.querySelectorAll(".medicine-check:checked").length, $("selectAll").checked,
  text("selectionCount"), app.statusText()], [2, true, "2 seçili", "2 ilaç seçildi."]);
$("selectAll").click();
check("kutu: ikinci dokunuş seçimi kaldırır", [doc.querySelectorAll(".medicine-check:checked").length,
  $("selectAll").checked, hidden("selectionBar")], [0, false, true]);
check("kutu: durum metni", app.statusText(), "Seçim kaldırıldı.");
$("selectAll").click();
$("selectAll").click();
check("kutu: üçüncü/dördüncü dokunuş sırayla çalışır", [doc.querySelectorAll(".medicine-check:checked").length,
  $("selectAll").checked], [0, false]);
// Tek satır seçilince kutu yarım (indeterminate) görünür; dokununca hepsini seçer.
doc.querySelector(".medicine-check").click();
check("tek seçimde kutu yarım", [$("selectAll").indeterminate, $("selectAll").checked], [true, false]);
$("selectAll").click();
check("yarımken dokununca hepsi seçilir", [doc.querySelectorAll(".medicine-check:checked").length, $("selectAll").indeterminate], [2, false]);
$("selectAll").click();
check("son dokunuş seçimi kaldırır", [doc.querySelectorAll(".medicine-check:checked").length, hidden("selectionBar")], [0, true]);

// --- 5d) Arama kutusu ---------------------------------------------------
const rows = () => doc.querySelectorAll(".medicine-row").length;
const search = value => {
  $("searchInput").value = value;
  $("searchInput").dispatchEvent(new app.window.Event("input", { bubbles: true }));
};
check("arama öncesi iki ilaç", rows(), 2);
search("majezik");
check("arama listeyi süzer", [rows(), doc.querySelector(".medicine-title").textContent.trim()], [1, "Majezik 100 mg"]);
search("MAJEZİK");
check("Türkçe karakterden bağımsız arama", rows(), 1);
search("bulunmayan");
check("eşleşme yoksa yol gösterilir", [rows(), /ile eşleşen ilaç yok/.test($("medicineList").textContent)], [0, true]);
search("");
check("arama temizlenince liste geri gelir", rows(), 2);

// --- 6) İletişim --------------------------------------------------------
click($("openMenu"));
click($("contactSupport"));
check("iletişim penceresi", [$("contactDialog").open, text("contactVersion")], [true, "v" + version]);
// Tur 19: e-posta bağlantısı kaldırıldı; GitHub sorun sayfası birincil oldu.
check("e-posta bağlantısı kaldırıldı", $("contactMail"), null);
check("GitHub sorun sayfası birincil", $("contactIssues").classList.contains("primary"), true);
check("gizlilik politikası ikincil", $("contactPrivacy").classList.contains("secondary"), true);
check("sorun bildirme bağlantısı", $("contactIssues").getAttribute("href"), "https://github.com/ozzkkk/ilachatirlatici/issues/new");
check("iletişim bağlantıları yeni sekmede", $("contactIssues").getAttribute("target"), "_blank");
$("contactDialog").close();

// --- 6b) Sırala çubuğu ve satır yerleşimi -------------------------------
const rowCss = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
const sortBar = $("sortBar");
check("sırala alanı üst çubuğun altında", Boolean(sortBar) && sortBar === doc.querySelector("main > section#sortBar"), true);
// Tur 7: tik satırı uyarı bandının değil, ilaç satırlarının hemen üstünde durur.
check("tik satırı ilaç listesinin hemen üstünde", sortBar.nextElementSibling.id, "medicineList");
check("özet · çipler · uyarı · durum · inceleme tik satırından önce",
  [...doc.querySelector("main").children].map(node => node.id)
    .filter(id => ["todaySummary", "chipsRow", "medicineAlerts", "status", "review", "sortBar", "medicineList"].includes(id)),
  ["todaySummary", "chipsRow", "medicineAlerts", "status", "review", "sortBar", "medicineList"]);
check("\u201cİlaç Listesi\u201d başlığı kaldırıldı", sortBar.querySelector("h1"), null);
const hiddenTitle = doc.querySelector("main > h1");
check("ekran okuyucu için gizli başlık var",
  [hiddenTitle?.classList.contains("visually-hidden"), hiddenTitle?.textContent], [true, "İlaç Takip — İlaç Listesi"]);
check("gizli başlık görsel yerleşimi etkilemez", /\.visually-hidden\{[^}]*position:absolute!important/.test(rowCss), true);
check("\u201cSırala\u201d etiketi kaldırıldı", sortBar.querySelector(".sort-control span"), null);
check("çubuk sırası: tik · seçim işlemleri", [...sortBar.children].map(node => node.className),
  ["select-all-wrap", "selection-bar hidden"]);
check("tümünü seç en solda", sortBar.firstElementChild.classList.contains("select-all-wrap"), true);
check("seçim işlemleri tikin sağında", [...sortBar.children].indexOf($("selectionBar")), 1);
check("arama ve sıralama sağa yaslı", /\.chips-row \.chips-search\{[^}]*margin:0 0 0 auto/.test(rowCss) && /\.chips-row \.chips-sort\{[^}]*margin:0;/.test(rowCss), true);
check("çipler satırı kaydırınca taşmaz", /\.chips-row\{[^}]*flex-wrap:wrap/.test(rowCss), true);
check("çipler satırı menü düğmesiyle hizalı", /\.chips-row\{display:flex;align-items:center;gap:8px/.test(rowCss), true);
check("seçim çubuğu ayrı satır değil", /\.sort-bar \.selection-bar\{[^}]*padding:0/.test(rowCss) && /\.sort-bar \.selection-bar\{[^}]*background:transparent/.test(rowCss), true);
// Tur 19: kutu, kart içindeki tiklerle aynı sütuna oturur (liste 12px + kart 18px = 30px).
check("tümünü seç satır hizasında (12px + 19px iç boşluk)", /\.sort-bar\{[^}]*padding:6px 12px/.test(rowCss) && /\.medicine-row\{[^}]*padding:16px 18px/.test(rowCss), true);
check("tümünü seç kutusu satır tikleriyle aynı sütunda", /\.sort-bar \.select-all-wrap\{[^}]*padding:0 0 0 19px/.test(rowCss)
  && /\.select-all-wrap input,\.medicine-select input\{[^}]*margin:0/.test(rowCss)
  && /\.medicine-select\{[^}]*width:17px/.test(rowCss), true);
const sortSelect = $("sortMedicines");
check("açılışta varsayılan sıralama mevcut doz bitişi", [sortSelect.value, sortSelect.options[0].value], ["actualEnd", "actualEnd"]);
check("sıralama etiketi", sortSelect.selectedOptions[0].textContent, "Mevcut bitiş");
check("sıralama seçenekleri", [...sortSelect.options].map(option => option.textContent),
  ["Mevcut bitiş", "Reçete", "Planlanan", "Eklenme"]);
check("sıralama tam açıklaması title'da", /mevcut doz bitişi · reçete tarihi · planlanan bitiş/.test(sortSelect.title), true);
sortSelect.value = "prescribedEndDate";
sortSelect.dispatchEvent(new app.window.Event("change", { bubbles: true }));
check("sıralama seçimi korunuyor", $("sortMedicines").value, "prescribedEndDate");
// Tur 9: seçim cihazda saklanır, yeniden açılışta geri gelir.
check("sıralama tercihi saklandı", app.window.localStorage.getItem("ilac-takip-sort-v1"), "prescribedEndDate");
doc.querySelector('#filterChips .filter-chip[data-filter="urgent"]').click();
check("filtre tercihi saklandı", app.window.localStorage.getItem("ilac-takip-filter-v1"), "urgent");
check("etkin çip acil", [doc.querySelector('#filterChips .filter-chip[data-filter="urgent"]').classList.contains("active"),
  doc.querySelector('#filterChips .filter-chip[data-filter="all"]').getAttribute("aria-pressed")], [true, "false"]);
const restoredPrefs = createApp({
  when: [2026, 12, 24, 12, 0],
  records: [medicine(), medicine({ id: "m2", name: "Majezik 100 mg", stock: 3, dailyUse: 1 })],
  storage: {"ilac-takip-sort-v1": "prescribedEndDate", "ilac-takip-filter-v1": "urgent"}
});
check("yeniden açılışta sıralama korunur", restoredPrefs.document.getElementById("sortMedicines").value, "prescribedEndDate");
check("yeniden açılışta filtre korunur",
  [restoredPrefs.document.querySelector('#filterChips .filter-chip[data-filter="urgent"]').classList.contains("active"),
   restoredPrefs.document.querySelector('#filterChips .filter-chip[data-filter="urgent"]').getAttribute("aria-pressed")], [true, "true"]);
restoredPrefs.close();
// Filtreyi eski hâline getir (sonraki kontroller "Tümü" varsayımıyla çalışır).
doc.querySelector('#filterChips .filter-chip[data-filter="all"]').click();
sortSelect.value = "";
sortSelect.dispatchEvent(new app.window.Event("change", { bubbles: true }));
sortSelect.value = "";
sortSelect.dispatchEvent(new app.window.Event("change", { bubbles: true }));
check("sırala çubuğunda tümünü seç", Boolean(sortBar.querySelector("#selectAll")), true);
check("ilk satırda seçim kutusu", Boolean(doc.querySelector(".medicine-row .row-head .medicine-select .medicine-check")), true);
const firstRow = doc.querySelector(".medicine-row");
check("satır başlığı yalnızca ilaç adı ve rozetten oluşur",
  [...firstRow.querySelector('.medicine-title-line').children].map(node => node.className.split(" ")[0]),
  ["medicine-title", "medicine-badge", "days-ring"]);
check("fotoğraf alanı tamamen kalktı",
  [Boolean(firstRow.querySelector(".medicine-thumb")), /\.medicine-thumb|\.thumb-plus|\.photo-/.test(rowCss)], [false, false]);
const rowTitle = firstRow.querySelector(".medicine-title");
check("satırda \u201cİlaç Adı\u201d etiketi yok", rowTitle.textContent.includes("İlaç Adı"), false);
check("satır başlığı yalnızca ilaç adı", rowTitle.textContent.trim(), "Parol 500 mg");
check("erişilebilir ad korunuyor", rowTitle.getAttribute("aria-label"), "Parol 500 mg ayrıntıları");
check("seçim kutusu ad ile aynı hizada", [
  /\.medicine-select\{[^}]*padding-top:2px/.test(rowCss),
  /\.medicine-select\{[^}]*width:17px/.test(rowCss),
  /\.medicine-title-line\{[^}]*align-items:flex-start/.test(rowCss)
], [true, true, true]);
check("fotoğraf ölçüsü değişkeni kalmadı", /--thumb-size/.test(rowCss), false);
const metaLines = [...firstRow.querySelectorAll(".medicine-meta")].map(node => node.textContent.split("　")[0].trim());
check("beş bilgi satırı", metaLines,
  ["Reçete Tarihi", "Doz Bitiş Tarihi", "Mevcut Doz Bitiş Tarihi", "Mevcut İlaç Miktarı", "Günlük Kullanım Miktarı"]);
check("tik satırı yapışkan değil (listenin hemen üstünde)", /\.sort-bar\{[^}]*position:static/.test(rowCss), true);
check("tik satırı çerçevesiz ve ince", /\.sort-bar\{[^}]*background:transparent;border:0/.test(rowCss)
  && /\.sort-bar\{[^}]*margin:12px 0 0/.test(rowCss), true);

// --- 6d) PDF dışa aktarma -----------------------------------------------
check("PDF/CSV düğmeleri çekmecede (Yedek geçmişinden sonra)",
  [...$("sideMenu").querySelectorAll("button")].filter(node => node.id !== "closeMenu").slice(0, 9).map(node => node.id),
  ["openReminders", "openHistory", "openSettings", "exportBackup", "importBackupButton", "openSnapshots", "exportPdf", "exportCsv", "menuArchive"]);
// PDF artık metin tabanlı: gömülü TTF fetch ile gelir, canvas kullanılmaz.
const fontBytes = fs.readFileSync(path.join(__dirname, "..", "assets", "fonts", "DejaVuSans-TR.ttf"));
app.window.fetch = async () => ({
  ok: true,
  arrayBuffer: async () => fontBytes.buffer.slice(fontBytes.byteOffset, fontBytes.byteOffset + fontBytes.byteLength)
});
const pdfBlobs = [];
app.window.Blob = class { constructor(parts, options) { pdfBlobs.push({parts, type: options && options.type}); } };
app.window.URL.createObjectURL = () => "blob:pdf";
app.window.URL.revokeObjectURL = () => {};
click($("exportPdf"));

// --- 7) Güvenli alan (durum çubuğu) -------------------------------------
const mainActivity = fs.readFileSync(path.join(__dirname, "..", "android/app/src/main/java/com/ozzkkk/ilactakip/MainActivity.java"), "utf8");
check("güvenli alan değişkeni tanımlı", /--safe-top\s*:\s*env\(safe-area-inset-top/.test(rowCss), true);
check("üst çubuk güvenli alanı kullanıyor", /\.topbar\{[^}]*padding-top:calc\(var\(--safe-top\)/.test(rowCss), true);
check("APK gerçek çentik yüksekliğini CSS'e aktarıyor", /setProperty\('--safe-top'/.test(mainActivity) && /systemBars\(\)/.test(mainActivity), true);
check("konsol hatası yok", app.errors.length, 0);

// --- 8) PDF (metin tabanlı) dışa aktarma: asenkron doğrulama -------------
(async () => {
  await new Promise(resolve => setTimeout(resolve, 300));
  check("PDF üretildi", pdfBlobs.length, 1);
  const first = pdfBlobs[0];
  check("MIME türü application/pdf", first && first.type, "application/pdf");
  const pdfText = Buffer.from(first.parts[0]).toString("latin1");
  check("PDF imzası ve sayfa sayısı", [pdfText.startsWith("%PDF-1.4"), pdfText.includes("/Count 1")], [true, true]);
  check("gömülü TTF (vektörel metin)", [pdfText.includes("/FontFile2"), pdfText.includes("/ToUnicode"), pdfText.includes("/DCTDecode")], [true, true, false]);
  check("PDF durum metni", /2 ilaç PDF olarak dışa aktarıldı \(metin tabanlı/.test(text("status")), true);
  search("majezik");
  click($("exportPdf"));
  await new Promise(resolve => setTimeout(resolve, 300));
  check("arama açıkken PDF yalnızca eşleşenleri aktarır", /1 ilaç PDF olarak dışa aktarıldı \(metin tabanlı/.test(text("status")), true);
  check("ikinci PDF de üretildi", pdfBlobs.length, 2);
  search("");
  check("PDF sonrası konsol hatası yok", app.errors.length, 0);

  // --- Tur 23: toplu seçim çubuğu yalnızca seçim varken görünür ----------
  const selApp = createApp({ when: [2026, 12, 25, 9, 30],
    records: [medicine(), medicine({ id: "m2", name: "Majezik 100 mg" })] });
  const s$ = id => selApp.document.getElementById(id);
  check("seçim yokken toplu seçim çubuğu gizli", s$("sortBar").classList.contains("hidden"), true);
  selApp.document.querySelector(".medicine-check").click();
  check("satır seçilince çubuk kendiliğinden çıkar",
    [s$("sortBar").classList.contains("hidden"), s$("selectionCount").textContent], [false, "1 seçili"]);
  s$("selectAll").click();
  check("çubuktaki tümünü seç hepsini seçer",
    [selApp.document.querySelectorAll(".medicine-check:checked").length, s$("selectionCount").textContent], [2, "2 seçili"]);
  s$("clearSelection").click();
  check("seçim bitince çubuk yine gizlenir", s$("sortBar").classList.contains("hidden"), true);
  check("seçim akışında konsol hatası yok", selApp.errors.length, 0);
  selApp.close();

  // --- Tur 22: boş listede üst bölge sade kalır ---------------------------
  const emptyApp = createApp({ when: [2026, 12, 25, 9, 30], records: [] });
  const eDoc = emptyApp.document;
  const e$ = id => eDoc.getElementById(id);
  check("boş listede filtre satırı gizli", e$("chipsRow").classList.contains("hidden"), true);
  check("boş listede tümünü seç çubuğu gizli", e$("sortBar").classList.contains("hidden"), true);
  check("boş liste mesajı yalnızca kart içinde", [eDoc.querySelector(".status").textContent.trim(),
    eDoc.querySelector(".empty-title").textContent], ["", "Henüz ilaç kaydı yok."]);
  check("boş listede ilk ilaç düğmesi", eDoc.querySelector(".empty-add").textContent, "İlk ilacını ekle");
  check("☰ ve 🏠 üst çubukta, çipler satırında değil",
    [Boolean(eDoc.querySelector(".topbar .topbar-actions #openMenu")),
     Boolean(eDoc.querySelector("#chipsRow #openMenu"))], [true, false]);
  check("boş listenin konsolu temiz", emptyApp.errors.length, 0);
  emptyApp.close();

  app.close();
  const failed = results.filter(ok => !ok).length;
  console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
  process.exit(failed ? 1 : 0);
})();
