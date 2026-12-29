// Yapı · erişilebilirlik · çevrimdışı sözleşmesi (tarayıcısız "e2e").
//
// Bu ortamda gerçek tarayıcı (Playwright/Chromium) yok; bu yüzden görsel
// regresyon yerine ölçülebilir sözleşmeler doğrulanır:
//   · HTML: benzersiz kimlikler, etiketli alanlar, type="button", alt metinleri
//   · CSS: dengeli süzdemeler, odak halkası, hareket azaltma, kırılım noktaları
//   · DOM: gerçek veriyle çizilen satırların yapısı ve sekme sırası
//   · Çevrimdışı: manifest ikonları + sw.js varlık listesi diskte gerçekten var
//
//   npm install && node test/structure.test.cjs
const fs = require("node:fs");
const path = require("node:path");
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}

const ROOT = path.join(__dirname, "..");
const read = file => fs.readFileSync(path.join(ROOT, file), "utf8");
const html = read("index.html");
const appJs = read("app.js");
const css = read("styles.css");
const swJs = read("sw.js");
const manifest = read("manifest.webmanifest");
const tick = (ms = 40) => new Promise(resolve => setTimeout(resolve, ms));
const SETTINGS_STORE = "ilac-takip-settings-v1";

(async () => {
  // --- 1) HTML sözleşmesi ------------------------------------------------
  const app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [
      medicine(),
      medicine({ id: "m2", name: "Majezik 100 mg", stock: 3, dailyUse: 1 }),
      medicine({ id: "m3", name: "Eski İlaç", stock: 0, dailyUse: 0, prescribedEndDate: "06.12.2026" })
    ]
  });
  await tick();
  const doc = app.document;
  const $ = id => doc.getElementById(id);

  const ids = [...doc.querySelectorAll("[id]")].map(node => node.id);
  check("kimlikler benzersiz", ids.length - new Set(ids).size, 0);
  check("kimlikler boş değil", ids.filter(id => !id.trim()).length, 0);

  // app.js'in aradığı her #kimlik HTML'de bulunmalı (dinamik olanlar hariç).
  const dynamicIds = new Set(["medicineTemplate"]);
  const referenced = [...new Set([...appJs.matchAll(/\$\("([A-Za-z][\w-]*)"\)/g)].map(match => match[1]))];
  check("app.js kimlik başvuruları HTML'de var", referenced.filter(id => !dynamicIds.has(id) && !ids.includes(id)), []);

  const buttons = [...doc.querySelectorAll("button")];
  check("her düğmede type var", buttons.filter(node => !node.getAttribute("type")).map(node => node.id || node.className), []);
  check("form içindeki düğmelerin türü açık", buttons.filter(node => node.closest("form") && !node.getAttribute("type")).length, 0);
  check("düğme sayısı (çekmece + pencereler dahil)", buttons.length > 40, true);

  const labelled = node => Boolean(node.getAttribute("aria-label")) || Boolean(node.labels && node.labels.length);
  const inputs = [...doc.querySelectorAll("input, select, textarea")];
  check("her form alanı etiketli", inputs.filter(node => !labelled(node)).map(node => node.id), []);
  check("görsellerin alt metni var", [...doc.querySelectorAll("img")].filter(node => node.getAttribute("alt") === null).length, 0);
  check("ikon düğmelerinin erişilebilir adı var",
    [...doc.querySelectorAll("button.icon-button, button.kebab")]
      .filter(node => !(node.getAttribute("aria-label") || node.textContent.trim())).length, 0);

  const dialogs = [...doc.querySelectorAll("dialog")];
  check("pencerelerde erişilebilir ad var",
    dialogs.filter(node => !node.querySelector("h2[id], .dialog-title[id]") && !node.getAttribute("aria-label")).map(node => node.id), []);
  check("her pencere başlığına bağlı", dialogs.filter(node => !node.getAttribute("aria-labelledby") && !node.getAttribute("aria-label")).map(node => node.id), []);
  check("pencere başlığı var", dialogs.filter(node => node.hasAttribute("aria-labelledby")
    && !doc.getElementById(node.getAttribute("aria-labelledby"))).map(node => node.id), []);
  check("kilit ekranı modal bildirir", [$("lockScreen").getAttribute("role"), $("lockScreen").getAttribute("aria-modal")], ["dialog", "true"]);
  check("kilit ekranı başlığa bağlı", $("lockScreen").getAttribute("aria-labelledby"), "lockTitle");
  check("tek ana bölge (main)", doc.querySelectorAll("main").length, 1);
  check("durum metni canlı bölge", $("status").getAttribute("role"), "status");
  check("uyarı bandı canlı bölge", $("medicineAlerts").getAttribute("aria-live"), "polite");
  check("menü düğmesi durumu bildirir", [$("openMenu").getAttribute("aria-expanded"), $("openMenu").getAttribute("aria-controls")], ["false", "sideMenu"]);
  check("sayfa dili Türkçe", doc.documentElement.lang, "tr");

  // --- 2) CSS sözleşmesi -------------------------------------------------
  const open = (css.match(/{/g) || []).length;
  const close = (css.match(/}/g) || []).length;
  check("CSS süzdemeleri dengeli", [open > 0, open === close], [true, true]);
  check("odak halkası tanımlı", /:focus-visible\{[^}]*outline/.test(css), true);
  check("hareket azaltma desteklenir", /@media\s*\(prefers-reduced-motion:\s*reduce\)/.test(css), true);
  check("küçük ekran kırılımı", /@media\s*\(max-width:\s*5[0-9]0px\)/.test(css), true);
  check("geniş ekran kırılımı", /@media\s*\(min-width:\s*\d{3,4}px\)/.test(css), true);
  check("dokunma ile kaydırma satırı", /\.medicine-row\{[^}]*touch-action:pan-y/.test(css), true);
  check("güvenli alan değişkeni", /--safe-top\s*:\s*env\(safe-area-inset-top/.test(css), true);
  check("koyu tema kuralları", /:root\[data-theme="dark"\] body\{background:#12161a/.test(css), true);
  // Tur 15: uygulama adı ile ilaç adları aynı puntoyu paylaşır (--list-title-size).
  check("uygulama adı ve ilaç adı aynı büyüklükte", [
    /\.brand strong\{[^}]*font-size:var\(--list-title-size\)[^}]*line-height:1\.2/.test(css),
    /\.medicine-title\{[^}]*font-size:var\(--list-title-size\)/.test(css)
  ], [true, true]);
  // Tur 23: ad ve düğmeler büyütüldü (telefon 20 px, masaüstü 26 px).
  check("punto ölçekli tek kaynak", [/:root\{[^}]*--list-title-size:calc\(24px \* var\(--text-scale\)/.test(css),
    /@media\(max-width:560px\)\{:root\{--list-title-size:calc\(20px \* var\(--text-scale\)\)\}\}/.test(css),
    /@media\(min-width:700px\)\{:root\{--list-title-size:calc\(26px \* var\(--text-scale\)\)\}\}/.test(css)], [true, true, true]);
  check("kompakt görünümde de eşit", [/:root\[data-list-view="compact"\]\{--list-title-size:calc\(18px \* var\(--text-scale\)\)\}/.test(css),
    /:root\[data-list-view="compact"\] \.medicine-title\{[^}]*font-size:var\(--list-title-size\)/.test(css)], [true, true]);
  // Üst çubuk düğmeleri: 46 px kutu, 24-25 px simge, 34 px logo.
  check("üst çubuk düğmeleri büyük", [/:root\{[^}]*--topbar-h:64px;--topbar-btn:46px/.test(css),
    /\.topbar \.icon-button\.topbar-icon\{[^}]*width:var\(--topbar-btn\);height:var\(--topbar-btn\)/.test(css),
    /\.topbar \.icon-button\.topbar-icon\{[^}]*font-size:25px/.test(css),
    /\.topbar \.home-button \.menu-ico-svg\{width:24px;height:24px/.test(css)], [true, true, true, true]);
  check("logo küçültüldü (34 → 26 px)", [/\.topbar \.brand-logo\{width:26px;height:26px/.test(css),
    /\.brand-logo\{[^}]*width:34px;height:34px/.test(css)], [true, true]);
  check("üst çubuk yüksekliği ve ad puntosu", [/:root\{[^}]*--topbar-h:64px/.test(css), /\.topbar\{[^}]*height:auto[^}]*min-height:66px/.test(css),
    /\.brand strong\{[^}]*font-size:var\(--list-title-size\)/.test(css)], [true, true, true]);
  check("yazı ölçeği değişkeni", /:root\{[^}]*--text-scale:1/.test(css) && /font-size:calc\(16px \* var\(--text-scale\)\)/.test(css), true);
  check("tik satırı satır tikleriyle aynı hizada", /\.sort-bar \.select-all-wrap\{[^}]*padding:0 0 0 19px/.test(css)
    && /\.medicine-select\{[^}]*width:17px/.test(css), true);

  // --- 3) Çizilen satırların yapısı (görsel regresyon yerine) -------------
  const rows = [...doc.querySelectorAll("#medicineList .medicine-row")];
  check("üç ilaç satırı çizildi", rows.length, 3);
  check("her satırda seçim kutusu", rows.filter(row => row.querySelector(".medicine-select input[type=checkbox]")).length, 3);
  check("satırlarda fotoğraf alanı yok (kaldırıldı)", rows.filter(row => row.querySelector(".medicine-thumb")).length, 0);
  check("satır tikleri etiketli", rows.filter(row => row.querySelector(".medicine-check")?.getAttribute("aria-label")).length, 3);
  check("⋮ düğmesi başta kapalı",
    rows.map(row => row.querySelector(".kebab")?.getAttribute("aria-expanded")), ["false", "false", "false"]);
  check("menüler başta kapalı", rows.filter(row => row.querySelector(".medicine-menu.hidden")).length, 3);
  check("beş bilgi satırı", rows[0].querySelectorAll(".medicine-meta").length, 5);
  const firstRowOrder = [...rows[0].querySelectorAll("input, button")].map(node => node.className.split(" ")[0]);
  check("sekme sırası: kutu → başlık → ⋮", firstRowOrder.slice(0, 3), ["medicine-check", "medicine-title", "kebab"]);
  check("tik satırı listenin hemen üstünde", $("sortBar").nextElementSibling.id, "medicineList");
  check("arama ve sıralama arama satırında", [$("searchRow").contains($("searchInput")), $("searchRow").contains($("sortMedicines"))], [true, true]);
  check("üst çubukta arama kutusu yok", Boolean(doc.querySelector(".topbar #searchInput")), false);
  check("arama satırının üç öğesi", [...$("searchRow").children].map(node => node.className.split(" ")[0]),
    ["search-wrap", "filter-control", "sort-control"]);
  check("arama esneyen sütun kuralı", /\.search-row \.search-wrap\{[^}]*flex:1 1 140px/.test(css), true);
  check("seçim çubuğu başta gizli", $("selectionBar").classList.contains("hidden"), true);
  check("seçim çubuğu tikin sağında", [...$("sortBar").children].indexOf($("selectionBar")), 1);

  // Durum rengi sınıfları yalnızca bilinen tonlardan gelir.
  const tones = [...new Set([...doc.querySelectorAll(".medicine-badge")].map(node => node.className.split(" ").pop()))];
  check("durum rozetleri bilinen tonlarda", tones.filter(tone => !["ok", "warn", "soon", "urgent"].includes(tone)), []);

  // --- 4) Çevrimdışı varlıkları -------------------------------------------
  const manifestJson = JSON.parse(manifest);
  check("manifest adı", manifestJson.name, "İlaç Takip");
  check("manifest tam ekran", manifestJson.display, "standalone");
  check("manifest simgeleri diskte", manifestJson.icons.filter(icon => !fs.existsSync(path.join(ROOT, icon.src))).map(icon => icon.src), []);
  const swAssets = [...swJs.matchAll(/"(\.\/[^"]+)"/g)].map(match => match[1].split("?")[0]).filter(asset => !asset.endsWith("/"));
  check("sw.js varlıkları diskte", swAssets.filter(asset => !fs.existsSync(path.join(ROOT, asset))), []);
  check("sw.js PDF yazı tipini önbellekler", swAssets.includes("./assets/fonts/DejaVuSans-TR.ttf"), true);
  check("sw.js uygulama kabuğunu önbellekler", ["app.js", "styles.css", "index.html"].every(file => swAssets.includes("./" + file)), true);
  check("PDF yazı tipi Türkçe glif içerir", (() => {
    const font = fs.readFileSync(path.join(ROOT, "assets/fonts/DejaVuSans-TR.ttf"));
    // cmap tablosunda ı (U+0131), ş (U+015F), ğ (U+011F) aralıkları bulunmalı.
    const hex = font.toString("hex");
    return ["0131", "015f", "011f"].every(code => hex.includes(code));
  })(), true);
  check("build:web yazı tipi klasörünü kopyalar", /"assets"/.test(read("scripts/build-web.mjs")), true);
  check("uygulama PDF yazı tipini göreli yolla yükler", /PDF_FONT_URL = "\.\/assets\/fonts\/DejaVuSans-TR\.ttf"/.test(appJs), true);
  check("Service Worker kaydı var", /serviceWorker\.register\(/.test(appJs), true);

  // --- 5) Küçük ekran / büyük yazı dayanıklılığı --------------------------
  $("openMenu").click();
  $("openSettings").click();
  $("settingTextScale").value = "1.3";
  $("settingTextScale").dispatchEvent(new app.window.Event("change", {bubbles: true}));
  $("applySettings").click();
  await tick();
  check("yazı ölçeği değişkeni güncellenir", doc.documentElement.style.getPropertyValue("--text-scale"), "1.3");
  check("ayarlar sonrası satırlar yeniden çizilir", doc.querySelectorAll("#medicineList .medicine-row").length, 3);
  check("yapı testi sonrası konsol hatası yok", app.errors.length, 0);
  app.close();

  // --- 5b) Görsel dil: kart listesi, durum şeridi, stok çubuğu ------------
  // Tur 19: stok düşümü artık 09:00'da; görsel testler saatten ÖNCE kurulur ki
  // kart/stok çubuğu beklentileri düşümden etkilenmesin.
  const visualApp = createApp({
    when: [2026, 12, 24, 8, 30],
    records: [
      medicine({ id: "v1", name: "MYFORTIC 360 MG.120 TABLET", stock: 2, dailyUse: 2 }),
      medicine({ id: "v2", name: "Majezik 100 mg", stock: 10, dailyUse: 2 })
    ]
  });
  await tick();
  const vdoc = visualApp.document;
  const firstRow = vdoc.querySelector("#medicineList .medicine-row");
  check("liste kart ızgarası", /\.medicine-list\{[^}]*display:grid;gap:10px/.test(css), true);
  check("satır kart görünümü", /\.medicine-row\{[^}]*border:1px solid #e3e6e9;border-radius:14px/.test(css), true);
  check("durum şeridi renkleri", [/\.medicine-row\[data-tone="urgent"\]::before\{background:#b3261e\}/.test(css),
    /\.medicine-row\[data-tone="ok"\]::before\{background:#16845d\}/.test(css)], [true, true]);
  check("satırda durum tonu işaretli", ["urgent", "warn", "soon", "ok", "none"].includes(firstRow.dataset.tone), true);
  check("stok çubuğu var", Boolean(firstRow.querySelector(".stock-meter")), true);
  check("stok çubuğu ekran okuyucudan gizli", firstRow.querySelector(".stock-meter").getAttribute("aria-hidden"), "true");
  check("stok çubuğu oranı ölçekli", (() => {
    const width = firstRow.querySelector(".stock-meter span").style.width;
    return /^\d+%$/.test(width) && Number(width.replace("%", "")) >= 4;
  })(), true);
  check("ayırıcı boşluk gizli ama metinde duruyor", [/\.meta-sep\{display:none\}/.test(css),
    firstRow.querySelector(".medicine-meta").textContent.includes("　")], [true, true]);
  check("etiket ve değer ayrı", [firstRow.querySelectorAll(".medicine-meta-label").length,
    firstRow.querySelectorAll(".medicine-meta-value").length], [5, 5]);
  check("etiket soluk, değer kalın", [/\.medicine-meta-label\{color:#5b646d;font-weight:600\}/.test(css),
    /\.medicine-meta-value\{color:#1d2329;font-weight:700/.test(css)], [true, true]);
  check("yumuşak hareket + hareket azaltma", [/:@keyframes/.test(css) || /@keyframes details-in/.test(css),
    /@media\(prefers-reduced-motion:reduce\)/.test(css)], [true, true]);
  check("boş liste çağrı ekranı CSS", [/\.empty-state\{display:grid/.test(css), /\.empty-add\{margin-top:10px\}/.test(css)], [true, true]);
  // Tur 39: satır işlemleri ⋮ menüsünde tek sırada — Ayrıntılar · Düzenle · ＋ Stok ekle · −1 doz · Sil.
  const menuItems = [...vdoc.querySelectorAll(".medicine-row .medicine-menu button")];
  check("menü öğe sırası", menuItems.map(button => button.textContent),
    ["Ayrıntılar", "Düzenle", "＋ Stok ekle", "−1 doz", "Sil", "Ayrıntılar", "Düzenle", "＋ Stok ekle", "−1 doz", "Sil"]);
  check("menüler satır başına bir kapsayıcı ve role=menu", [vdoc.querySelectorAll(".medicine-row > .medicine-menu").length,
    vdoc.querySelectorAll(".medicine-row .medicine-menu[role=menu]").length], [2, 2]);
  check("menü öğeleri aynı boyda ve ölçekli", [/\.medicine-menu button,\.reminder-menu button\{[^}]*padding:12px 14px;min-height:40px/.test(css),
    /\.medicine-menu button,\.reminder-menu button\{[^}]*font-size:calc\(15px \* var\(--text-scale\)\)/.test(css)], [true, true]);
  check("sil öğesi tehlike renginde, menüde düz stilde", [menuItems[4].classList.contains("danger"),
    /\.medicine-menu \.danger,\.reminder-menu \.danger\{background:none;border:0;/.test(css)], [true, true]);

  // Tur 12: kompakt görünüm + kalan gün halkası (kart görünümünde gizli).
  const ring = firstRow.querySelector(".days-ring");
  check("halka var ve dekoratif", [Boolean(ring), ring.getAttribute("aria-hidden")], [true, "true"]);
  check("halka durum tonunu taşır", ring.dataset.tone, firstRow.dataset.tone);
  check("halka doluluk oranı 6-100 arası", (() => {
    const pct = Number(ring.style.getPropertyValue("--pct"));
    return pct >= 6 && pct <= 100;
  })(), true);
  check("beş bilgi satırı sarmalayıcı içinde", firstRow.querySelectorAll(".medicine-metas > .medicine-meta").length, 5);
  check("halka metni rozetle aynı gün sayısı", [ring.querySelector("b").textContent.trim(),
    ring.querySelector("small").textContent.trim(), firstRow.querySelector(".medicine-badge").textContent],
    ["0", "günlük", "Bugün bitiyor"]);
  check("kart görünümünde halka gizli", /\.days-ring\{display:none/.test(css), true);
  check("kompakt görünümde halka görünür", /:root\[data-list-view="compact"\] \.days-ring\{[^}]*display:grid/.test(css), true);
  check("kompakt görünüm tek kart listesi", /:root\[data-list-view="compact"\] \.medicine-list\{display:block/.test(css), true);
  check("kompakt görünümde rozet yerine halka", /:root\[data-list-view="compact"\] \.medicine-badge\{display:none\}/.test(css), true);
  // Tur 19: arama satırı kaydırınca yukarı gider; kartlar çubuğun arkasında kesilmez.
  check("üst bölge yapışkan değil", [/\.search-row\{[^}]*position:static/.test(css), /\.search-row\{[^}]*position:sticky/.test(css)], [true, false]);
  check("sayfa yatayda kaymaz", /html\{[^}]*overflow-x:hidden/.test(css) && /body\{[^}]*overflow-x:hidden/.test(css), true);
  check("dokunma halkası kapatıldı", /-webkit-tap-highlight-color:transparent/.test(css), true);
  check("odak halkası yalnız klavyede", /button:focus:not\(:focus-visible\)/.test(css), true);
  check("arama odağında halka", /\.search-wrap:focus-within input\{border-color:#16845d/.test(css), true);
  check("çekmece ve menü köşe/gölge tutarlı", [/\.add-menu\{[^}]*border-radius:14px/.test(css), /\.side-menu\{[^}]*width:min\(86vw,330px\)[^}]*border-radius:0 20px 20px 0/.test(css)], [true, true]);
  check("kompakt görünüm koyu tema desteği", /:root\[data-theme="dark"\] \.days-ring small\{color:#9aa4ae\}/.test(css), true);
  check("görsel satır testleri sonrası konsol hatası yok", visualApp.errors.length, 0);
  visualApp.close();

  // --- 5a) İlaç fotoğrafı özelliği tamamen kaldırıldı ---------------------
  check("fotoğraf penceresi yok", doc.getElementById("photoDialog"), null);
  check("fotoğraf düğmeleri yok", ["photoAdd", "photoSearch", "photoUrl", "photoRemove", "closePhoto"]
    .filter(id => doc.getElementById(id) !== null), []);
  check("fotoğraf dosya girişleri yok", [...doc.querySelectorAll('input[type="file"][accept*="image"]')]
    .map(node => node.id), []);
  check("webden görsel arama ayarı yok", [html.includes("settingImages"), html.includes("kutu resmini webden")], [false, false]);
  check("küçük resim sınıfı ne HTML'de ne CSS'te", [html.includes("medicine-thumb"), /\.medicine-thumb/.test(css)], [false, false]);
  check("fotoğraf arama motoru app.js'te yok",
    ["searchWikipediaPhoto", "searchCommonsPhotos", "searchBingPhotos", "searchDuckDuckGoPhotos",
     "searchOpenversePhotos", "loadMedicineImages", "putMedicinePhoto", "openPhotoDb", "webImages", "WEB_PHOTO_STORE"]
      .filter(name => appJs.includes(name)), []);
  check("fotoğraf deposu/CORS köprüsü izi yok",
    [/ilac-takip-foto/.test(appJs), /ilac-takip-image-cache/.test(appJs), /PHOTO_PROXIES/.test(appJs)], [false, false, false]);
  check("fotoğraf CSS kuralları yok",
    [/\.photo-/.test(css), /\.thumb-plus/.test(css), /\.medicine-photo/.test(css)], [false, false, false]);
  check("satırda yalnızca kutu, başlık ve ⋮ düğmesi var",
    [...rows[0].querySelectorAll(".row-head input, .row-head button")].map(node => node.className.split(" ")[0]),
    ["medicine-check", "medicine-title", "kebab"]);
  check("prospektüs alanları (eski) hâlâ yok", [doc.querySelector(".prospektus"), doc.querySelector(".medicine-full-name"),
    doc.getElementById("prospektusDialog")], [null, null, null]);

  // --- 5a2) Tur 25: hatırlatıcılar ayrı bir menü sayfası -------------------
  const pageHtml = html.slice(html.indexOf('id="reminderDialog"'), html.indexOf('id="reminderFormDialog"'));
  check("hatırlatıcı menüsü sayfa sınıfında", /id="reminderDialog" class="page-dialog"/.test(html), true);
  check("sayfa başlığı, geri düğmesi, sayaç ve alt şerit",
    ['class="page-head"', 'id="reminderDialogTitle"', 'id="closeReminders"', 'class="page-back"',
     'id="reminderCount"', 'class="page-body"', 'class="page-foot"', 'id="newReminder"']
      .map(needle => pageHtml.includes(needle)), [true, true, true, true, true, true, true, true]);
  check("geri düğmesi erişilebilir", [/id="closeReminders"[^>]*aria-label="Geri — ilaç listesine dön"/.test(pageHtml),
    />‹</.test(pageHtml)], [true, true]);
  check("eski ✕ / Kapat düğmeleri kalktı", [/drawer-close/.test(pageHtml), /class="secondary">Kapat</.test(pageHtml)], [false, false]);
  // Tur 24 hatası: kapalıyken display:flex yüzünden sayfa açılışta görünüyordu.
  check("sayfa kapalıyken gizli", /dialog\.page-dialog:not\(\[open\]\)\{display:none\}/.test(css), true);
  check("sayfa yalnızca açıkken flex", /dialog\.page-dialog\[open\]\{display:flex/.test(css), true);
  check("tam ekran sayfa, üst çubuğun altında", [
    /dialog\.page-dialog\{[^}]*position:fixed;left:0;right:0;bottom:0;top:var\(--topbar-h\)/.test(css),
    /dialog\.page-dialog\{[^}]*width:100%;max-width:900px/.test(css),
    /dialog\.page-dialog\{[^}]*z-index:800/.test(css),
    /dialog\.page-dialog\{[^}]*border-radius:0/.test(css)], [true, true, true, true]);
  check("sayfa geçişi ve hareket azaltma", [/@keyframes page-in/.test(css),
    /prefers-reduced-motion:reduce\)\{dialog\.page-dialog\[open\]\{animation:none\}/.test(css)], [true, true]);
  check("sayfa koyu tema karşılığı", [/:root\[data-theme="dark"\] dialog\.page-dialog\{background:#0f1418/.test(css),
    /:root\[data-theme="dark"\] \.page-head,/.test(css)], [true, true]);
  check("gövde kaydırılır, alt şerit sabit", [/dialog\.page-dialog \.page-body|\.page-body\{[^}]*overflow-y:auto/.test(css),
    /\.page-foot\{[^}]*flex:0 0 auto/.test(css)], [true, true]);

  // --- 5b) Menü çekmecesi: bölümler, simge sprite'ı, sayaç ---------------
  const navHtml = html.slice(html.indexOf('id="sideMenu"'), html.indexOf('</nav>', html.indexOf('id="sideMenu"')));
  check("çekmece bölümleri", [...navHtml.matchAll(/class="menu-section-title">([^<]+)</g)].map(m => m[1]),
    ["Kısayollar", "Yedekleme", "Dışa aktarma", "Arşiv"]);
  check("çekmecede kapat düğmesi", /id="closeMenu"[^>]*aria-label="Menüyü kapat"/.test(navHtml), true);
  check("çekmece simgeleri sprite'tan", [(html.match(/<symbol id="i-[a-z]+"/g) || []).length,
    (navHtml.match(/<use href="#i-[a-z]+"/g) || []).length >= 12], [14, true]);
  check("çekmece özeti ve alt not", [/id="menuSummary"/.test(navHtml), /menu-foot-note/.test(navHtml)], [true, true]);
  check("çekmece arşiv sayacı", [/id="archiveViewLabel"/.test(navHtml), /id="archiveCount" class="menu-count"/.test(navHtml)], [true, true]);
  check("çekmece kart ve satır CSS", [/\.side-menu\{[^}]*width:min\(86vw,330px\)/.test(css),
    /\.side-menu \.menu-tile\{display:flex/.test(css), /\.side-menu \.menu-group button\{display:flex/.test(css)], [true, true, true]);
  check("çekmece simge ve sayaç CSS", [/\.menu-ico-svg\{width:20px;height:20px/.test(css),
    /\.menu-count\{flex:0 0 auto;min-width:24px/.test(css)], [true, true]);
  check("çekmecede klavye odak halkası", /\.side-menu \.menu-tile:focus-visible/.test(css), true);
  check("çekmece özeti CSS", [/\.menu-summary\{margin:8px 6px 0/.test(css),
    /\.menu-summary\[data-tone="urgent"\]\{background:#fdf0ef/.test(css)], [true, true]);

  // --- 5c) Hatırlatıcı formu: bölümlü düzen + canlı özet ------------------
  const formHtml = html.slice(html.indexOf('id="reminderFormDialog"'), html.indexOf('id="pinDialog"'));
  check("hatırlatıcı formu üç bölüm", (formHtml.match(/class="rf-group-title"/g) || []).length, 3);
  check("bölüm başlıkları", [...formHtml.matchAll(/class="rf-group-title">([^<]+)</g)].map(m => m[1]),
    ["Ne için?", "Ne zaman?", "Geçerlilik"]);
  check("canlı özet bölgesi", [/id="reminderSummary"[^>]*aria-live="polite"/.test(formHtml),
    /id="reminderSummaryText"/.test(formHtml)], [true, true]);
  check("hızlı saat çipleri", [...formHtml.matchAll(/class="rf-chip" data-time="(\d\d:\d\d)"/g)].map(m => m[1]), ["08:00", "13:00", "21:00"]);
  check("çipler formu göndermez", (formHtml.match(/<button type="button" class="rf-chip"/g) || []).length, 3);
  check("etkin anahtarı ve açıklaması", [/name="enabled" type="checkbox"/.test(formHtml), /class="rf-switch-text"/.test(formHtml)], [true, true]);
  check("her alan rf-field", (formHtml.match(/class="rf-field(?: hidden)?"/g) || []).length, 10);
  check("form kabuğu CSS", [/#reminderFormDialog\{width:min\(96vw,540px\);padding:0;border-radius:16px/.test(css),
    /\.rf-grid\{display:grid;grid-template-columns:1fr 1fr/.test(css)], [true, true]);
  check("özet ve anahtar CSS", [/\.rf-summary\{display:flex/.test(css), /\.rf-summary\[data-state="off"\]\{background:#f0f2f4/.test(css),
    /\.rf-switch input\{appearance:none/.test(css)], [true, true, true]);
  check("yapışkan düğme şeridi + dar ekran", [/\.rf-actions\{position:sticky;bottom:0/.test(css),
    /@media\(max-width:480px\)\{\s*\.rf-grid\{grid-template-columns:1fr\}/.test(css)], [true, true]);
  check("hatırlatıcı formunda hareket azaltma", /\.rf-field select,\.rf-field input,\.rf-chip,\.rf-switch input/.test(css), true);

  // Liste görünümü ayarı: varsayılan kart, kalıcı ayarla kompakt.
  const defaultApp = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()] });
  await tick();
  check("varsayılan liste görünümü kart", defaultApp.document.documentElement.dataset.listView, "card");
  check("ayarlarda liste görünümü seçeneği", [
    Boolean(defaultApp.document.getElementById("settingListView")),
    [...defaultApp.document.querySelectorAll("#settingListView option")].map(option => option.value)
  ], [true, ["card", "compact"]]);
  check("varsayılan görünüm testi sonrası konsol hatası yok", defaultApp.errors.length, 0);
  defaultApp.close();
  const compactApp = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine()],
    storage: {[SETTINGS_STORE]: {listView: "compact"}}
  });
  await tick();
  check("kayıtlı kompakt görünüm uygulanır", compactApp.document.documentElement.dataset.listView, "compact");
  check("geçersiz liste görünümü karta düşer", (() => {
    const bad = createApp({when: [2026, 12, 24, 12, 0], records: [medicine()], storage: {[SETTINGS_STORE]: {listView: "grid"}}});
    const view = bad.document.documentElement.dataset.listView;
    bad.close();
    return view;
  })(), "card");
  check("kompakt görünüm testi sonrası konsol hatası yok", compactApp.errors.length, 0);
  compactApp.close();

  // Boş liste: ikon + düğme; düğme ilaç ekleme penceresini açar.
  const emptyApp = createApp({ when: [2026, 12, 24, 12, 0], records: [] });
  await tick();
  const edoc = emptyApp.document;
  const emptyAdd = edoc.querySelector("#medicineList .empty-add");
  check("boş durumda ekle düğmesi", [Boolean(emptyAdd), emptyAdd.textContent], [true, "İlk ilacını ekle"]);
  check("boş durum metni", edoc.querySelector("#medicineList .empty-title").textContent, "Henüz ilaç kaydı yok.");
  emptyAdd.click();
  check("boş durum düğmesi pencereyi açar", edoc.getElementById("medicineDialog").open, true);
  edoc.getElementById("cancelMedicine").click();
  // Arama sırasında düğme yerine yol gösterilir.
  const searchInput = edoc.getElementById("searchInput");
  searchInput.value = "zzz";
  searchInput.dispatchEvent(new emptyApp.window.Event("input", {bubbles: true}));
  check("arama boş sonucunda ekle düğmesi yok", Boolean(edoc.querySelector("#medicineList .empty-add")), false);
  check("arama boş sonucunda açıklama var", /eşleşen ilaç yok/.test(edoc.querySelector("#medicineList .empty-title").textContent), true);
  check("boş durum testleri sonrası konsol hatası yok", emptyApp.errors.length, 0);
  emptyApp.close();

  // --- 6) Modal odak yönetimi: tuzak, ESC, odağı geri verme --------------
  const modalApp = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [medicine()],
    storage: {[SETTINGS_STORE]: {lockEnabled: true, lockPin: "e135dcd0c630d21a"}}
  });
  await tick();
  const mdoc = modalApp.document;
  const $m = id => mdoc.getElementById(id);
  const focusables = root => [...root.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )].filter(node => !node.closest(".hidden") && !node.hasAttribute("hidden"));
  const press = (key, options = {}) => {
    const target = mdoc.activeElement && mdoc.activeElement !== mdoc.body ? mdoc.activeElement : mdoc;
    return target.dispatchEvent(new modalApp.window.KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...options}));
  };
  // Kilit ekranı: ESC kilidi açmaz, Tab içinde döner.
  check("kilit ekranı açık", $m("lockScreen").classList.contains("hidden"), false);
  press("Escape");
  check("ESC kilidi açmaz", $m("lockScreen").classList.contains("hidden"), false);
  const lockItems = focusables($m("lockScreen"));
  lockItems[0].focus();
  check("kilit ekranında odak PIN alanına verilebilir", mdoc.activeElement.id, "lockInput");
  lockItems[lockItems.length - 1].focus();
  press("Tab");
  check("kilit ekranında Tab başa döner", mdoc.activeElement.id, lockItems[0].id);
  $m("lockInput").value = "1234";
  $m("lockUnlock").click();
  check("PIN ile kilit açıldı", $m("lockScreen").classList.contains("hidden"), true);

  // Ayar penceresi: açılışta odak içeride, Tab döngüsü kapalı, ESC kapatır.
  $m("openMenu").click();
  $m("openSettings").focus();
  $m("openSettings").click();
  const settingsDialog = $m("settingsDialog");
  check("pencere açıldı", settingsDialog.open, true);
  check("açılışta odak pencere içinde", settingsDialog.contains(mdoc.activeElement), true);
  const dialogItems = focusables(settingsDialog);
  dialogItems[0].focus();
  press("Tab", {shiftKey: true});
  check("Shift+Tab ilk öğeden sona döner", mdoc.activeElement, dialogItems[dialogItems.length - 1]);
  press("Tab");
  check("Tab son öğeden başa döner", mdoc.activeElement, dialogItems[0]);
  press("Escape");
  check("ESC pencereyi kapatır", settingsDialog.open, false);
  check("kapanınca odak açan düğmeye döner", mdoc.activeElement.id, "openSettings");
  $m("closeSettings").click();

  // İç içe pencereler: ESC yalnız en üsttekini kapatır, odak açan düğmeye döner.
  $m("openMenu").click();
  $m("openSettings").focus();
  $m("openSettings").click();
  $m("changePin").focus();
  $m("changePin").click();
  check("iç içe PIN penceresi açıldı", $m("pinDialog").open, true);
  press("Escape");
  check("ESC yalnız üstteki pencereyi kapatır", [$m("pinDialog").open, $m("settingsDialog").open], [false, true]);
  check("odak PIN düğmesine döner", mdoc.activeElement.id, "changePin");
  press("Escape");
  check("ESC ayarları da kapatır", $m("settingsDialog").open, false);

  // Alarm penceresi ESC ile kapanmaz (yanlışlıkla kapatılmasın).
  $m("alarmDialog").showModal();
  check("alarm penceresi açıldı", $m("alarmDialog").open, true);
  press("Escape");
  check("ESC alarmı kapatmaz", $m("alarmDialog").open, true);
  $m("alarmDialog").close();
  check("modal testleri sonrası konsol hatası yok", modalApp.errors.length, 0);
  modalApp.close();

  // ---- Tur 26/28: düğmeler solda · ad ortada · "Bugün" kartı ------------
  const t26 = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()], stub: window => { window.console.warn = () => {}; } });
  await new Promise(resolve => setTimeout(resolve, 40));
  const tdoc = t26.document;
  const t$ = id => tdoc.getElementById(id);
  const topbar = tdoc.querySelector(".topbar");
  check("üst çubuk sırası: düğmeler · ad · denge · saat", [...topbar.children].map(node => node.id || node.className),
    ["topbar-actions", "brand", "topbar-spacer", "topbarClock"]);
  check("düğmeler üst çubuğun solunda", [topbar.firstElementChild.contains(t$("openMenu")),
    topbar.firstElementChild.contains(t$("homeButton"))], [true, true]);
  check("logo ve ad ortada", [topbar.children[1].classList.contains("brand"),
    Boolean(tdoc.querySelector(".brand .brand-logo"))], [true, true]);
  check("logo adın solunda", [tdoc.querySelector(".brand").firstElementChild.classList.contains("brand-logo"),
    tdoc.querySelector(".brand").lastElementChild.tagName], [true, "STRONG"]);
  check("ortalamа kuralları", [/\.topbar \.brand\{flex:1 1 auto;justify-content:center/.test(css),
    /\.topbar-spacer\{[^}]*width:calc\(var\(--topbar-btn\) \* 2 \+ var\(--topbar-btn-gap\)\)/.test(css),
    /\.topbar \.brand-logo\{width:26px;height:26px/.test(css)], [true, true, true]);
  check("filtre satırı kaldırıldı", [tdoc.querySelector("#filterChips"), tdoc.querySelector("#chipsRow")], [null, null]);
  check("arama satırı aramayla başlar", [...t$("searchRow").children].map(node => node.className.split(" ")[0]),
    ["search-wrap", "filter-control", "sort-control"]);
  check("bugün kartı üst bölgede", tdoc.querySelector("main").firstElementChild.nextElementSibling.id, "todaySummary");
  check("kart başlık · sıradaki · sayaçlar",
    [tdoc.querySelector(".today-kicker").textContent.trim(), Boolean(t$("todayNextTime")),
     [...tdoc.querySelectorAll(".today-stats .today-stat span")].map(node => node.textContent)],
    ["Bugün", true, ["Alındı", "Bekliyor", "Alınmadı"]]);
  check("kartın üç sayacı sayı gösterir",
    ["todayTaken", "todayWaiting", "todayMissed"].every(id => /^\d+$/.test(t$(id).textContent)), true);
  check("kart CSS: üç sütun sayaç", /\.today-stats\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/.test(css), true);
  check("kart CSS: yuvarlak köşe + yumuşak zemin", [/\.today-card\{[^}]*border-radius:16px/.test(css),
    /\.today-card\{[^}]*background:linear-gradient/.test(css)], [true, true]);
  check("kart CSS: sıradaki saat büyük", /\.today-next-time\{[^}]*font-size:calc\(34px \* var\(--text-scale\)\)/.test(css), true);
  check("eski ince özet şeridi kalktı", [tdoc.querySelector(".today-summary"), /\.today-summary\{/.test(css)], [null, false]);
  check("filtre kodu app.js'te yok", [/statusFilter|matchesStatusFilter|filter-chip/.test(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8"))
    ? false : true], [true]);
  check("Tur 26 sonrası konsol hatası yok", t26.errors.length, 0);
  t26.close();

  // ---- Tur 27: kalan gün belirteci "… günlük kaldı" ----------------------
  const t27 = createApp({
    when: [2026, 12, 24, 12, 0],
    records: [
      medicine({ id: "a", name: "Dört Gün", stock: 4, dailyUse: 1, stockUpdatedAt: "2026-12-24" }),
      medicine({ id: "b", name: "Altı Gün", stock: 6, dailyUse: 1, stockUpdatedAt: "2026-12-24" })
    ],
    stub: window => { window.console.warn = () => {}; }
  });
  await new Promise(resolve => setTimeout(resolve, 40));
  const badges27 = [...t27.document.querySelectorAll(".medicine-row .medicine-badge")].map(node => node.textContent);
  check("kalan gün belirteci: 'günlük kaldı'", badges27.filter(text => /^\d+ günlük kaldı$/.test(text)).length >= 2, true);
  check("eski 'gün kaldı' biçimi kalmadı", badges27.filter(text => /^\d+ gün kaldı$/.test(text)).length, 0);
  check("rozet metni örnekleri", [badges27.includes("3 günlük kaldı"), badges27.includes("5 günlük kaldı")], [true, true]);
  check("kalan gün metni tek kaynaktan (app.js)", /days \+ " günlük kaldı"/.test(fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8")), true);
  check("Tur 27 öncesi/sonrası konsol hatası yok", t27.errors.length, 0);
  t27.close();

  // ---- Tur 28: menüler arşiv görünümü gibi tam sayfa ---------------------
  const t28 = createApp({ when: [2026, 12, 24, 12, 0], records: [medicine()], stub: window => { window.console.warn = () => {}; } });
  await new Promise(resolve => setTimeout(resolve, 40));
  const pdoc = t28.document;
  const p$ = id => pdoc.getElementById(id);
  // Tur 34: ilaç detay sayfası da aynı düzeni kullanır (altı sayfa).
  const pageIds = ["settingsDialog", "reminderDialog", "contactDialog", "historyDialog", "snapshotDialog", "medicineDetailDialog"];
  check("altı menü de sayfa sınıfında", pageIds.filter(id => p$(id).classList.contains("page-dialog")), pageIds);
  check("hepsinde geri düğmesi · başlık · gövde", pageIds.filter(id => {
    const dialog = p$(id);
    return Boolean(dialog.querySelector(".page-head .page-back")) && Boolean(dialog.querySelector(".page-head h2"))
      && Boolean(dialog.querySelector(".page-body"));
  }), pageIds);
  check("geri düğmeleri ‹ taşır", pageIds.map(id => p$(id).querySelector(".page-back").textContent),
    ["‹", "‹", "‹", "‹", "‹", "‹"]);
  check("tur 25 davranışı korunur (modal değil)",
    [/openPageDialog\(/.test(appJs), /PAGE_DIALOG_IDS = \["settingsDialog", "reminderDialog", "contactDialog", "historyDialog", "snapshotDialog", "medicineDetailDialog", "widgetDiagDialog"\]/.test(appJs),
     /dialog\.show\(\);/.test(appJs)], [true, true, true]);
  check("üst çubuk sabit ve ad ortalı", [/\.topbar\{[^}]*position:fixed;top:0;left:0;right:0/.test(css),
    /body\{padding-top:var\(--topbar-h\)\}/.test(css) || /body\{[^}]*padding-top:var\(--topbar-h\)/.test(css),
    /\.topbar-spacer\{/.test(css)], [true, true, true]);
  check("sayfa açıkken arka plan kilitli", [/\.page-open\{overflow:hidden\}/.test(css) || /body\.page-open\{overflow:hidden\}/.test(css),
    /body\.page-open \.fab-wrap\{display:none\}/.test(css)], [true, true]);

  // Açılış / kapanış davranışı: aynı anda tek sayfa, Esc ve 🏠 kapatır.
  p$("openMenu").click();
  p$("openSettings").click();
  await new Promise(resolve => setTimeout(resolve, 20));
  check("ayarlar sayfa olarak açıldı", [p$("settingsDialog").open, pdoc.body.classList.contains("page-open")], [true, true]);
  check("sayfa açıkken arka plan kaymaz", pdoc.documentElement.style.overflow, "hidden");
  check("sayfa açıkken üst çubuk yerinde", [Boolean(pdoc.querySelector(".topbar #openMenu")),
    Boolean(pdoc.querySelector(".topbar #homeButton")), Boolean(pdoc.querySelector(".topbar .brand"))], [true, true, true]);
  pdoc.dispatchEvent(new t28.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await new Promise(resolve => setTimeout(resolve, 20));
  check("Esc sayfayı kapatır", [p$("settingsDialog").open, pdoc.body.classList.contains("page-open")], [false, false]);
  check("kapanınca kaydırma kilidi açılır", pdoc.documentElement.style.overflow, "");
  p$("openMenu").click();
  p$("openReminders").click();
  await new Promise(resolve => setTimeout(resolve, 20));
  p$("openMenu").click();
  p$("openSettings").click();
  await new Promise(resolve => setTimeout(resolve, 20));
  check("menüden menüye geçişte tek sayfa açık",
    [p$("reminderDialog").open, p$("settingsDialog").open], [false, true]);
  p$("homeButton").click();
  await new Promise(resolve => setTimeout(resolve, 20));
  check("🏠 açık sayfayı kapatır", [p$("settingsDialog").open, pdoc.body.classList.contains("page-open")], [false, false]);
  p$("openMenu").click();
  p$("openHistory").click();
  await new Promise(resolve => setTimeout(resolve, 20));
  check("kullanım geçmişi de sayfa", [p$("historyDialog").open,
    Boolean(pdoc.querySelector("#historyDialog .page-foot"))], [true, true]);
  p$("closeHistory").click();
  await new Promise(resolve => setTimeout(resolve, 20));
  p$("openMenu").click();
  p$("openSnapshots").click();
  await new Promise(resolve => setTimeout(resolve, 20));
  check("yedek geçmişi de sayfa", [p$("snapshotDialog").open, p$("closeSnapshots").classList.contains("page-back")], [true, true]);
  p$("closeSnapshots").click();
  await new Promise(resolve => setTimeout(resolve, 20));
  p$("openMenu").click();
  p$("contactSupport").click();
  await new Promise(resolve => setTimeout(resolve, 20));
  check("iletişim de sayfa", [p$("contactDialog").open,
    Boolean(pdoc.querySelector("#contactDialog .page-body .contact-actions"))], [true, true]);
  p$("contactClose").click();
  await new Promise(resolve => setTimeout(resolve, 20));
  check("Tur 28 sonrası konsol hatası yok", t28.errors.length, 0);
  t28.close();

  // ---- Tur 29: üst çubuğun sağ ucunda saat ------------------------------
  check("saat kuralları", [/\.topbar-clock\{position:absolute/.test(css),
    /right:calc\(var\(--safe-right\) \+ 12px\)/.test(css),
    /font-variant-numeric:tabular-nums/.test(css),
    /pointer-events:none/.test(css),
    /:root\[data-theme="dark"\] \.topbar-clock\{/.test(css)], [true, true, true, true, true]);
  check("saat dikeyde ortalanır", /top:calc\(\(var\(--topbar-h\) \+ var\(--safe-top, 0px\)\) \/ 2\)/.test(css), true);
  check("saat yazı boyutuyla ölçeklenir", /\.topbar-clock\{[^}]*font-size:calc\(15px \* var\(--text-scale\)\)/.test(css), true);
  check("saat kodu", [/function syncTopbarClock\(/.test(appJs), /function topbarClockText\(/.test(appJs),
    /window\.setInterval\(syncTopbarClock, 1000\)/.test(appJs),
    /syncTopbarClock\(\);refreshRinging\(\);reconcileStock\(\)/.test(appJs)], [true, true, true, true]);

  const t29 = createApp({ when: [2026, 12, 24, 9, 5], records: [medicine()], stub: window => { window.console.warn = () => {}; } });
  await new Promise(resolve => setTimeout(resolve, 40));
  const c29 = t29.document.getElementById("topbarClock");
  check("saat açılışta yazılır", c29.textContent, "09:05");
  check("saat başlığı tarih taşır", c29.title, "24 Aralık 2026 Perşembe");
  check("saat sayfa açıkken de görünür", (() => {
    t29.document.getElementById("openMenu").click();
    t29.document.getElementById("openSettings").click();
    return [t29.document.getElementById("settingsDialog").open, c29.isConnected,
      t29.document.querySelector(".topbar").contains(c29)];
  })(), [true, true, true]);
  check("Tur 29 sonrası konsol hatası yok", t29.errors.length, 0);
  t29.close();

  const failed = results.filter(ok => !ok).length;
  console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
  process.exit(failed ? 1 : 0);
})();
