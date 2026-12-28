// Tur 3: tema (sistem/açık/koyu), "Bugün" kartı,
// kaydırarak silme + geri alma. (Tur 26: filtre çipleri kaldırıldı.)
//
//   npm install && node test/theme.test.cjs
const fs = require("node:fs");
const path = require("node:path");
const { createApp, medicine } = require("./boot.cjs");

const results = [];
function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  results.push(ok);
  console.log((ok ? "PASS  " : "FAIL  ") + label + "  → " + JSON.stringify(actual) + (ok ? "" : " (beklenen " + JSON.stringify(expected) + ")"));
}

const REMINDER_STORE = "ilac-takip-reminders-v1";
const SETTINGS_STORE = "ilac-takip-settings-v1";
const tick = (ms = 40) => new Promise(resolve => setTimeout(resolve, ms));
const quiet = window => { window.console.warn = () => {}; };

const reminder = (overrides = {}) => ({
  id: "r1", kind: "medicine", medicineId: "m1", title: "", repeat: "daily", time: "08:00",
  weekday: 1, dayOfMonth: 1, startDate: "2026-12-18", endDate: "", enabled: true,
  createdAt: Date.UTC(2026, 11, 17), ...overrides
});
// Kalan gün: 3 günlük stok / günlük 1 → 40 gün (yeşil), 6 Aralık bitişli (süresi geçmiş), 7 gün kalan.
const records = () => [
  medicine({ id: "m1", name: "Parol 500 mg", stock: 40, dailyUse: 1, stockUpdatedAt: "2026-12-24" }),
  medicine({ id: "m2", name: "Eski İlaç", stock: 0, dailyUse: 0, prescribedEndDate: "06.12.2026", prescriptionDate: "" }),
  medicine({ id: "m3", name: "Yakın İlaç", stock: 7, dailyUse: 1, stockUpdatedAt: "2026-12-24" })
];
const rowNames = doc => [...doc.querySelectorAll(".medicine-row .medicine-title")].map(node => node.textContent.trim());
const css = fs.readFileSync(path.join(__dirname, "..", "styles.css"), "utf8");
const appJs = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");

(async () => {
  // --- 1) Varsayılan tema: sistem (açık) ---------------------------------
  let app = createApp({ when: [2026, 12, 24, 12, 0], records: records(), storage: { [REMINDER_STORE]: [reminder()] }, stub: quiet });
  await tick();
  let doc = app.document;
  let $ = id => doc.getElementById(id);
  check("varsayılan tema açık", doc.documentElement.dataset.theme, "light");
  check("tema meta etiketi", doc.querySelector('meta[name="theme-color"]').getAttribute("content"), "#f5f6f8");
  check("ayarlarda tema seçici", $("settingTheme").value, "system");
  check("koyu tema CSS kuralları", /:root\[data-theme="dark"\]/.test(css), true);
  check("koyu temada yüzey rengi", /:root\[data-theme="dark"\] \.history-card\{background:#1b2027/.test(css), true);
  // Tur 47 (#98): .medicine-row tekilleştirildi — swipe sözleşmesi etkin blokta aranır.
  check("swipe CSS", /\.medicine-row\{[^}]*touch-action:pan-y/.test(css), true);

  // --- 2) Ayarlardan koyu tema ------------------------------------------
  $("openMenu").click();
  $("openSettings").click();
  $("settingTheme").value = "dark";
  $("settingTheme").dispatchEvent(new app.window.Event("change"));
  await tick();
  check("koyu tema uygulandı", doc.documentElement.dataset.theme, "dark");
  check("koyu tema meta rengi", doc.querySelector('meta[name="theme-color"]').getAttribute("content"), "#12161a");
  check("tema kaydedildi", JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE)).theme, "dark");
  check("tema durum metni", /Tema: Koyu/.test($("status").textContent), true);
  $("settingTheme").value = "light";
  $("settingTheme").dispatchEvent(new app.window.Event("change"));
  check("açık temaya dönüş", doc.documentElement.dataset.theme, "light");
  check("konsol hatası yok (tema)", app.errors.length, 0);
  app.close();

  // --- 3) Sistem koyu tercihini izler -----------------------------------
  app = createApp({
    when: [2026, 12, 24, 12, 0],
    records: records(),
    stub: window => {
      quiet(window);
      window.matchMedia = query => ({matches: /prefers-color-scheme: dark/.test(query), media: query, addEventListener() {}, removeEventListener() {}});
    }
  });
  await tick();
  check("sistem koyu → koyu tema", app.document.documentElement.dataset.theme, "dark");
  app.close();

  // --- 4) "Bugün" kartı --------------------------------------------------
  app = createApp({ when: [2026, 12, 24, 12, 0], records: records(), storage: { [REMINDER_STORE]: [reminder()] }, stub: quiet });
  await tick();
  doc = app.document; $ = id => doc.getElementById(id);
  check("bugün kartı görünür", $("todaySummary").classList.contains("hidden"), false);
  check("kart başlığı", doc.querySelector(".today-kicker").textContent.trim(), "Bugün");
  check("sıradaki doz satırı",
    [$("todayNextLabel").textContent, $("todayNextTime").textContent, $("todayNextName").textContent],
    ["Sıradaki ilaç", "08:00", "Parol 500 mg"]);
  check("kart sayaçları: alındı · bekliyor · alınmadı",
    [$("todayTaken").textContent, $("todayWaiting").textContent, $("todayMissed").textContent], ["0", "1", "0"]);
  check("kart çizimi süsleme", [doc.querySelector(".today-card-art svg") !== null,
    doc.querySelector(".today-card-art").getAttribute("aria-hidden")], [true, "true"]);
  $("todaySummaryOpen").click();
  check("özet geçmişi açar", $("historyDialog").open, true);
  $("historyDialog").close();
  $("openMenu").click();
  $("archiveView").click();
  await tick();
  check("arşivde bugün kartı gizli", $("todaySummary").classList.contains("hidden"), true);
  $("archiveView").click();
  await tick();

  // --- 5) Durum filtresi kaldırıldı (Tur 26) ------------------------------
  check("filtre çipleri DOM'dan kaldırıldı",
    [doc.querySelector("#filterChips"), doc.querySelector(".filter-chip"), doc.querySelector(".filter-chips")],
    [null, null, null]);
  check("filtre kodu temizlendi",
    [/statusFilter/.test(appJs), /matchesStatusFilter/.test(appJs), /ilac-takip-filter-v1/.test(appJs)],
    [false, false, false]);
  check("filtre CSS kuralları kaldırıldı", [/\.filter-chip/.test(css), /\.chips-row/.test(css)], [false, false]);
  // Tur 45 (#94): rapor 9.3 ile STOK filtresi eklendi (ayrı seçmelik, ayrı depo anahtarı);
  // Tur 26'da kaldırılan DURUM filtresi (çipler, statusFilter) hâlâ yok.
  check("arama satırı: arama + stok filtresi + sıralama", [...doc.getElementById("searchRow").children]
    .map(node => node.className.split(" ")[0]), ["search-wrap", "filter-control", "sort-control"]);
  check("filtre yokken tüm satırlar listelenir", rowNames(doc), ["Yakın İlaç", "Parol 500 mg", "Eski İlaç"]);
  // Arama hâlâ daraltır; filtre kalktıktan sonra boş sonuç metni sade kalır.
  $("searchInput").value = "zzz";
  $("searchInput").dispatchEvent(new app.window.Event("input", { bubbles: true }));
  check("arama sonucu boş", [rowNames(doc), doc.querySelector(".empty-title").textContent],
    [[], "“zzz” ile eşleşen ilaç yok."]);
  $("searchInput").value = "";
  $("searchInput").dispatchEvent(new app.window.Event("input", { bubbles: true }));
  check("arama temizlenince liste döner", rowNames(doc), ["Yakın İlaç", "Parol 500 mg", "Eski İlaç"]);
  check("filtre kaldırıldıktan sonra konsol hatası yok", app.errors.length, 0);

  // --- 6) Kaydırarak silme + geri al ------------------------------------
  const row = doc.querySelector('.medicine-row[data-medicine-id="m3"]');
  const swipeEvent = (type, x, y = 300) => new app.window.MouseEvent(type, {clientX: x, clientY: y, bubbles: true});
  row.querySelector(".medicine-title").dispatchEvent(swipeEvent("pointerdown", 320));
  row.querySelector(".medicine-title").dispatchEvent(swipeEvent("pointermove", 220));
  check("kaydırma sırasında dönüşüm", row.style.transform, "translateX(-96px)");
  row.querySelector(".medicine-title").dispatchEvent(swipeEvent("pointerup", 220));
  await tick();
  check("sola kaydırınca silindi", rowNames(doc), ["Parol 500 mg", "Eski İlaç"]);
  check("geri al şeridi görünür", $("undoToast").classList.contains("hidden"), false);
  check("geri al metni", $("undoText").textContent, "“Yakın İlaç” silindi.");
  check("kayıt gerçekten silindi", app.saved().map(item => item.id), ["m1", "m2"]);
  $("undoButton").click();
  await tick();
  check("geri alınca liste eski hâline döndü", rowNames(doc), ["Yakın İlaç", "Parol 500 mg", "Eski İlaç"]);
  check("geri alınca kayıt yeniden yazıldı", app.saved().map(item => item.id), ["m1", "m2", "m3"]);
  check("geri al şeridi kapandı", $("undoToast").classList.contains("hidden"), true);
  check("geri alma durum metni", /geri getirildi/.test($("status").textContent), true);

  // Kısa kaydırma silmez.
  const row2 = doc.querySelector('.medicine-row[data-medicine-id="m1"]');
  row2.querySelector(".medicine-title").dispatchEvent(swipeEvent("pointerdown", 320));
  row2.querySelector(".medicine-title").dispatchEvent(swipeEvent("pointermove", 300));
  row2.querySelector(".medicine-title").dispatchEvent(swipeEvent("pointerup", 300));
  await tick();
  check("kısa kaydırma silmez", rowNames(doc).length, 3);
  check("kısa kaydırmada dönüşüm sıfırlandı", row2.style.transform, "");
  check("konsol hatası yok", app.errors.length, 0);
  app.close();

  // --- 7) Uygulama kilidi (PIN) -----------------------------------------
  app = createApp({ when: [2026, 12, 24, 12, 0], records: records(), stub: quiet });
  await tick();
  doc = app.document; $ = id => doc.getElementById(id);
  check("kilit başta kapalı", $("lockScreen").classList.contains("hidden"), true);
  $("openMenu").click();
  $("openSettings").click();
  check("kilit ayarı boş", [$("settingLock").checked, $("changePin").textContent], [false, "PIN belirle"]);
  $("changePin").click();
  check("PIN penceresi açıldı", $("pinDialog").open, true);
  $("pinNew").value = "1234";
  $("pinRepeat").value = "12345";
  $("pinSave").click();
  check("eşleşmeyen PIN reddedildi", $("pinError").textContent, "PIN’ler eşleşmiyor.");
  $("pinNew").value = "123";
  $("pinRepeat").value = "123";
  $("pinSave").click();
  check("kısa PIN reddedildi", $("pinError").textContent, "PIN 4–6 haneli rakam olmalı.");
  $("pinNew").value = "1234";
  $("pinRepeat").value = "1234";
  $("pinSave").click();
  await tick();
  const lockSettings = JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE));
  check("PIN kaydedildi", [lockSettings.lockEnabled, /^[0-9a-f]{16}$/.test(lockSettings.lockPin)], [true, true]);
  check("PIN düz metin saklanmaz", lockSettings.lockPin.includes("1234"), false);
  check("PIN düğmesi etiketi", $("changePin").textContent, "PIN değiştir");
  check("kilit durum metni", /PIN kaydedildi/.test($("status").textContent), true);
  app.close();

  // --- 8) Kilit ekranı: yanlış/doğru PIN --------------------------------
  app = createApp({ when: [2026, 12, 24, 12, 0], records: records(), storage: { [SETTINGS_STORE]: lockSettings }, stub: quiet });
  await tick();
  doc = app.document; $ = id => doc.getElementById(id);
  check("açılışta kilitli", $("lockScreen").classList.contains("hidden"), false);
  $("lockInput").value = "9999";
  $("lockUnlock").click();
  check("yanlış PIN reddedildi", [$("lockScreen").classList.contains("hidden"), $("lockError").textContent],
    [false, "PIN hatalı, tekrar deneyin."]);
  $("lockInput").value = "1234";
  $("lockUnlock").click();
  check("doğru PIN kilidi açar", $("lockScreen").classList.contains("hidden"), true);
  check("kilit açıldı metni", $("status").textContent, "Kilit açıldı.");
  // Ekran kapalı kalma süresi 0 dakika → hemen yeniden kilitlenir.
  $("openMenu").click();
  $("openSettings").click();
  $("settingLockMinutes").value = "0";
  $("applySettings").click();
  await tick();
  Object.defineProperty(doc, "hidden", { value: true, configurable: true });
  doc.dispatchEvent(new app.window.Event("visibilitychange"));
  Object.defineProperty(doc, "hidden", { value: false, configurable: true });
  doc.dispatchEvent(new app.window.Event("visibilitychange"));
  await tick();
  check("süre dolunca yeniden kilitlenir", $("lockScreen").classList.contains("hidden"), false);
  $("lockForgot").click();
  await tick();
  check("PIN sıfırlama kilidi kapatır", JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE)).lockEnabled, false);
  check("kilit kapatma metni", /kilidi kapatıldı/.test($("status").textContent), true);
  check("kilit sonrası konsol hatası yok", app.errors.length, 0);
  app.close();

  // --- 9) Biyometrik kilit (WebAuthn platform doğrulayıcı) --------------
  // jsdom'da PublicKeyCredential yok: düğmeler devre dışı olmalı.
  app = createApp({ when: [2026, 12, 24, 12, 0], records: records(), stub: quiet });
  await tick();
  doc = app.document; $ = id => doc.getElementById(id);
  $("openMenu").click();
  $("openSettings").click();
  check("biyometri desteklenmiyorken düğme kapalı", $("setupBiometric").disabled, true);
  check("biyometri durumu açıklanır", /desteklemiyor/.test($("biometricState").textContent), true);
  check("kilit ekranı biyometri düğmesi gizli", $("lockBiometric").classList.contains("hidden"), true);
  $("closeSettings").click();
  app.close();

  // Destekleniyormuş gibi davran: kayıt → kilit ekranı → biyometri ile açma.
  const bioStub = (behavior = "ok") => window => {
    quiet(window);
    window.PublicKeyCredential = function PublicKeyCredential() {};
    Object.defineProperty(window.navigator, "credentials", {
      configurable: true,
      value: {
        create: async () => ({rawId: new Uint8Array([1, 2, 3, 4]).buffer, id: "AQIDBA"}),
        get: async () => {
          if (behavior === "fail") {
            const error = new Error("iptal");
            error.name = "NotAllowedError";
            throw error;
          }
          return {id: "AQIDBA"};
        }
      }
    });
  };
  const pinSettings = {lockEnabled: true, lockPin: "e135dcd0c630d21a", lockMinutes: 5}; // PIN 1234
  app = createApp({ when: [2026, 12, 24, 12, 0], records: records(), storage: {[SETTINGS_STORE]: {...pinSettings, bioId: ""}}, stub: bioStub() });
  await tick();
  doc = app.document; $ = id => doc.getElementById(id);
  check("kilit açılışta kapalı (PIN)", $("lockScreen").classList.contains("hidden"), false);
  check("biyometri kayıtlı değilken düğme gizli", $("lockBiometric").classList.contains("hidden"), true);
  $("lockInput").value = "1234";
  $("lockUnlock").click();
  await tick();
  check("PIN ile açıldı", $("lockScreen").classList.contains("hidden"), true);
  $("openMenu").click();
  $("openSettings").click();
  check("biyometri düğmesi etkin", $("setupBiometric").disabled, false);
  $("setupBiometric").click();
  await tick(80);
  const bioSaved = JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE));
  check("kimlik base64url saklandı", bioSaved.bioId, "AQIDBA");
  check("biyometri kayıt metni", /etkinleştirildi/.test($("status").textContent), true);
  check("biyometri durumu açık", /açık/.test($("biometricState").textContent), true);
  check("kaldır düğmesi etkin", $("clearBiometric").disabled, false);
  $("closeSettings").click();
  app.close();

  app = createApp({ when: [2026, 12, 24, 12, 0], records: records(), storage: {[SETTINGS_STORE]: {...pinSettings, bioId: "AQIDBA"}}, stub: bioStub() });
  await tick();
  doc = app.document; $ = id => doc.getElementById(id);
  check("biyometri düğmesi kilit ekranında görünür", $("lockBiometric").classList.contains("hidden"), false);
  $("lockBiometric").click();
  await tick(80);
  check("biyometri kilidi açar", $("lockScreen").classList.contains("hidden"), true);
  check("biyometri açma metni", $("status").textContent, "Kilit parmak izi / yüz ile açıldı.");
  app.close();

  app = createApp({ when: [2026, 12, 24, 12, 0], records: records(), storage: {[SETTINGS_STORE]: {...pinSettings, bioId: "AQIDBA"}}, stub: bioStub("fail") });
  await tick();
  doc = app.document; $ = id => doc.getElementById(id);
  $("lockBiometric").click();
  await tick(80);
  check("başarısız biyometri kilidi açmaz", $("lockScreen").classList.contains("hidden"), false);
  check("biyometri hatası PIN'e yönlendirir", /PIN ile açın/.test($("lockError").textContent), true);
  $("lockInput").value = "1234";
  $("lockUnlock").click();
  check("PIN yedek yol çalışır", $("lockScreen").classList.contains("hidden"), true);
  app.close();

  app = createApp({ when: [2026, 12, 24, 12, 0], records: records(), storage: {[SETTINGS_STORE]: {...pinSettings, bioId: "AQIDBA"}}, stub: bioStub() });
  await tick();
  doc = app.document; $ = id => doc.getElementById(id);
  $("lockInput").value = "1234";
  $("lockUnlock").click();
  $("openMenu").click();
  $("openSettings").click();
  $("clearBiometric").click();
  await tick();
  check("biyometri kaldırıldı", JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE)).bioId, "");
  check("kaldırma metni", /kaldırıldı/.test($("status").textContent), true);
  check("kaldırınca kilit ekranı düğmesi gizlenir", $("lockBiometric").classList.contains("hidden"), true);
  // Kilit kapatılınca cihaza bağlı biyometri kimliği de silinir.
  $("settingLock").checked = true;
  $("settingLock").dispatchEvent(new app.window.Event("change", {bubbles: true}));
  check("yeniden açılan kilit PIN korur", JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE)).lockEnabled, true);
  $("settingLock").checked = false;
  $("settingLock").dispatchEvent(new app.window.Event("change", {bubbles: true}));
  check("kilit kapanınca biyometri kimliği silinir", JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE)).bioId, "");
  $("closeSettings").click();
  app.close();

  // PIN sıfırlama (kilit kapatma) da biyometriyi temizler.
  app = createApp({ when: [2026, 12, 24, 12, 0], records: records(), storage: {[SETTINGS_STORE]: {...pinSettings, bioId: "AQIDBA"}}, stub: bioStub() });
  await tick();
  doc = app.document; $ = id => doc.getElementById(id);
  $("lockForgot").click();
  await tick();
  check("PIN sıfırlama biyometriyi de siler", JSON.parse(app.window.localStorage.getItem(SETTINGS_STORE)).bioId, "");
  check("PIN sıfırlama kilidi kapatır", $("lockScreen").classList.contains("hidden"), true);
  app.close();

  // Koyu tema: biyometri düğmesi ve durum metni ayrı kurallarla gelir.
  check("biyometri düğmesi temel stil", /#lockBiometric\{[^}]*background:#1f6feb/.test(css), true);
  check("biyometri düğmesi koyu tema", /:root\[data-theme="dark"\] #lockBiometric\{[^}]*background:#2f6fd0/.test(css), true);
  check("biyometri durumu koyu tema", /:root\[data-theme="dark"\] #biometricState\{[^}]*color:#9aa4ae/.test(css), true);

  // --- 8b) Kart görünümünün koyu tema karşılığı -------------------------
  check("koyu temada kart yüzeyi", /:root\[data-theme="dark"\] \.medicine-row\{background:#1b2027;border-color:#2c333b/.test(css), true);
  check("koyu temada durum şeritleri", [/:root\[data-theme="dark"\] \.medicine-row\[data-tone="urgent"\]::before\{background:#ff6b5e\}/.test(css),
    /:root\[data-theme="dark"\] \.medicine-row\[data-tone="ok"\]::before\{background:#4fd1a1\}/.test(css)], [true, true]);
  check("koyu temada stok çubuğu ve etiketler", [/:root\[data-theme="dark"\] \.stock-meter\{background:#2c333b\}/.test(css),
    /:root\[data-theme="dark"\] \.medicine-meta-label\{color:#9aa4ae\}/.test(css),
    /:root\[data-theme="dark"\] \.medicine-meta-value\{color:#e6e9ec\}/.test(css)], [true, true, true]);
  check("koyu temada boş durum kartı", /:root\[data-theme="dark"\] \.empty-state\{background:#1b2027;border-color:#39424c\}/.test(css), true);

  // --- 9) CDN kütüphaneleri önbelleğe alınır ----------------------------
  const swJs = fs.readFileSync(path.join(__dirname, "..", "sw.js"), "utf8");
  check("CDN betikleri önbelleklenir", /CDN_HOSTS = \["cdn\.jsdelivr\.net", "cdnjs\.cloudflare\.com"\]/.test(swJs)
    && /ilac-takip-cdn-v1/.test(swJs), true);
  check("CDN önbelleği arka planda tazelenir", /event\.waitUntil\(fetch\(request\)/.test(swJs), true);

  // Tur 12: kompakt görünüm ve geçmiş halkası koyu temada okunur kalır.
  check("koyu: kompakt liste yüzeyi", /:root\[data-theme="dark"\]\[data-list-view="compact"\] \.medicine-list\{background:#1b2027;border-color:#2c333b\}/.test(css), true);
  check("koyu: halka içi yüzey", /:root\[data-theme="dark"\]\[data-list-view="compact"\] \.days-ring::after\{background:#1b2027\}/.test(css), true);
  check("koyu: geçmiş halkası içi", /:root\[data-theme="dark"\] \.history-ring::after\{background:#1b2027\}/.test(css), true);
  check("koyu: arama satırı zemini", /:root\[data-theme="dark"\] \.search-row\{background:#12161a;border-bottom-color:#2c333b\}/.test(css), true);
  check("koyu: bugün kartı ve sayaçları", [/:root\[data-theme="dark"\] \.today-card\{background:linear-gradient/.test(css),
    /:root\[data-theme="dark"\] \.today-stat\{background:#1b2a24/.test(css),
    /:root\[data-theme="dark"\] \.today-stat\[data-tone="wait"\] strong\{color:#f0bb5c\}/.test(css)], [true, true, true]);
  check("koyu: uyum halkası tonları", /:root\[data-theme="dark"\] \.history-card\[data-tone="zayif"\] \.history-ring\{--ring:#ff6b5e\}/.test(css), true);

  // Tur 13: hatırlatıcı formu koyu temada da kart dilini korur.
  check("koyu: form yüzeyi ve bölüm çizgileri", [/:root\[data-theme="dark"\] \.reminder-form\{background:#1b2027;color:#e6e9ec\}/.test(css),
    /:root\[data-theme="dark"\] \.rf-head,:root\[data-theme="dark"\] \.rf-group\{border-bottom-color:#2c333b\}/.test(css)], [true, true]);
  check("koyu: özet paneli", [/:root\[data-theme="dark"\] \.rf-summary\{background:#1d3b32/.test(css),
    /:root\[data-theme="dark"\] \.rf-summary\[data-state="off"\]\{background:#242a31/.test(css)], [true, true]);
  check("koyu: alanlar ve anahtar", [/:root\[data-theme="dark"\] \.rf-field select,:root\[data-theme="dark"\] \.rf-field input\{background:#12161a/.test(css),
    /:root\[data-theme="dark"\] \.rf-switch input:checked\{background:#2f9e79\}/.test(css)], [true, true]);
  check("koyu: düğme şeridi", /:root\[data-theme="dark"\] \.rf-actions\{background:#1b2027;border-top-color:#2c333b\}/.test(css), true);

  // Tur 14: menü çekmecesi koyu temada da aynı dili korur.
  check("koyu: çekmece yüzeyi ve başlık çizgisi", [/:root\[data-theme="dark"\] \.side-menu\{background:#1b2027/.test(css),
    /:root\[data-theme="dark"\] \.side-menu-head\{border-bottom-color:#2c333b\}/.test(css)], [true, true]);
  check("koyu: kısayol kartları", [/:root\[data-theme="dark"\] \.side-menu \.menu-tile\{background:#20262d/.test(css),
    /:root\[data-theme="dark"\] \.menu-tile \.menu-ico\{background:#1d3b32;color:#7fe0b8\}/.test(css)], [true, true]);
  check("koyu: satır simgeleri ve sayfa notu", [/:root\[data-theme="dark"\] \.menu-group \.menu-ico,/.test(css),
    /:root\[data-theme="dark"\] \.menu-foot-note\{color:#9aa4ae\}/.test(css)], [true, true]);
  check("koyu: arşiv sayacı ve özet", [/:root\[data-theme="dark"\] \.menu-count\{background:#2f9e79/.test(css),
    /:root\[data-theme="dark"\] \.menu-summary\[data-tone="urgent"\]\{background:#3a2326/.test(css)], [true, true]);

  const failed = results.filter(ok => !ok).length;
  console.log(failed ? "\n" + failed + " kontrol başarısız" : "\nTüm " + results.length + " kontrol geçti");
  process.exit(failed ? 1 : 0);
})();
