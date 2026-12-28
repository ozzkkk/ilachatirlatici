// Web kökünü Capacitor'ün beklediği www/ klasörüne kopyalar.
// Depo kökü GitHub Pages için olduğu gibi kalır; www/ üretilen bir klasördür (.gitignore).
import { cp, mkdir, readdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "www");

// Basit dosya listesi: kök dizini tarayıp yalnızca uygulama varlıklarını alıyoruz.
const ENTRIES = [
  "index.html",
  "privacy.html",
  "common.js",
  "settings.js",
  "theme.js",
  "lock.js",
  "reminders.js",
  "app.js",
  "styles.css",
  "sw.js",
  "manifest.webmanifest",
  "icons",
  "assets"
];

async function exists(target) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

for (const entry of ENTRIES) {
  const source = path.join(root, entry);
  if (!(await exists(source))) throw new Error("Eksik varlık: " + entry);
  await cp(source, path.join(out, entry), { recursive: true });
}

const files = await readdir(out);
console.log("www/ hazır:", files.join(", "));
