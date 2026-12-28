#!/usr/bin/env node
// Tek kaynaktan (version.json) sürüm numarasını tüm dosyalara uygular veya doğrular.
//
//   node tools/set-version.mjs 2026.12.25.1   # sürümü yaz
//   node tools/set-version.mjs --check        # kayma var mı kontrol et (CI)
//
// Sürüm numarası hem cache anahtarı hem de ?v= sorgu parametresi olarak kullanılır;
// bu yüzden tarih tabanlı ve artan bir biçim beklenir: YYYY.MM.DD.N
import { readFileSync, writeFileSync } from "node:fs";

const VERSION_FILE = "version.json";
const VERSION_PATTERN = /^\d{4}\.\d{2}\.\d{2}\.\d+$/;

const args = process.argv.slice(2);
const check = args.includes("--check");
const requested = args.find(arg => !arg.startsWith("-"));

function read(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    throw new Error("Okunamayan dosya: " + path);
  }
}

function currentVersion() {
  const parsed = JSON.parse(read(VERSION_FILE));
  if (typeof parsed.version !== "string" || !VERSION_PATTERN.test(parsed.version)) {
    throw new Error(VERSION_FILE + " içindeki sürüm " + VERSION_PATTERN + " biçiminde olmalı.");
  }
  return parsed.version;
}

// Her giriş tek bir yerdeki tek bir sürüm yazımını hedefler; desen tutmazsa hata verir.
const targets = (version) => [
  ["app.js", /const APP_BUILD = "[^"]*";/, 'const APP_BUILD = "' + version + '";'],
  ["index.html", /common\.js\?v=[^"]+/, "common.js?v=" + version],
  ["index.html", /settings\.js\?v=[^"]+/, "settings.js?v=" + version],
  ["index.html", /theme\.js\?v=[^"]+/, "theme.js?v=" + version],
  ["index.html", /lock\.js\?v=[^"]+/, "lock.js?v=" + version],
  ["index.html", /reminders\.js\?v=[^"]+/, "reminders.js?v=" + version],
  ["index.html", /app\.js\?v=[^"]+/, "app.js?v=" + version],
  ["index.html", /styles\.css\?v=[^"]+/, "styles.css?v=" + version],
  ["index.html", /manifest\.webmanifest\?v=[^"]+/, "manifest.webmanifest?v=" + version],
  ["sw.js", /common\.js\?v=[^"'`]+/, "common.js?v=" + version],
  ["sw.js", /settings\.js\?v=[^"'`]+/, "settings.js?v=" + version],
  ["sw.js", /theme\.js\?v=[^"'`]+/, "theme.js?v=" + version],
  ["sw.js", /lock\.js\?v=[^"'`]+/, "lock.js?v=" + version],
  ["sw.js", /reminders\.js\?v=[^"'`]+/, "reminders.js?v=" + version],
  ["sw.js", /app\.js\?v=[^"'`]+/, "app.js?v=" + version],
  ["sw.js", /styles\.css\?v=[^"'`]+/, "styles.css?v=" + version],
  ["sw.js", /manifest\.webmanifest\?v=[^"'`]+/, "manifest.webmanifest?v=" + version],
  ["package.json", /"version": "[^"]+"/, '"version": "' + version + '"']
];

function apply(version) {
  const contents = new Map();
  for (const [file, pattern, replacement] of targets(version)) {
    const text = contents.get(file) ?? read(file);
    if (!pattern.test(text)) throw new Error(file + " içinde sürüm yazımı bulunamadı: " + pattern);
    contents.set(file, text.replace(pattern, replacement));
  }
  return contents;
}

function verify(version) {
  const problems = [];
  for (const [file, pattern, expected] of targets(version)) {
    const text = read(file);
    // Beklenen yazım dosyada var mı, ve desen hâlâ orayı mı hedefliyor?
    if (!text.includes(expected)) problems.push(file + " beklenen sürümü içermiyor: " + expected);
    const found = text.match(pattern)?.[0];
    if (!found) problems.push(file + " içinde sürüm yazımı bulunamadı: " + pattern);
    else if (found !== expected) problems.push(file + " sürümü kaymış: " + found + " ≠ " + expected);
  }
  const declared = JSON.parse(read(VERSION_FILE));
  if (declared.version !== version) problems.push(VERSION_FILE + " uyuşmuyor.");
  return problems;
}

if (check) {
  const version = currentVersion();
  const problems = verify(version);
  if (problems.length) {
    console.error("Sürüm numaraları tutarsız (node tools/set-version.mjs " + version + "):");
    for (const problem of problems) console.error(" - " + problem);
    process.exit(1);
  }
  console.log("Sürüm numaraları tutarlı: " + version);
} else {
  if (!requested) throw new Error("Kullanım: node tools/set-version.mjs <sürüm> | --check");
  if (!VERSION_PATTERN.test(requested)) throw new Error("Sürüm biçimi YYYY.MM.DD.N olmalı: " + requested);
  const contents = apply(requested);
  writeFileSync(VERSION_FILE, JSON.stringify({ version: requested }, null, 2) + "\n");
  for (const [file, text] of contents) writeFileSync(file, text);
  console.log("Sürüm " + requested + " olarak güncellendi.");
}
