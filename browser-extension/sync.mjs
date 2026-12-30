#!/usr/bin/env node

import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHROME = path.join(__dirname, "chrome");
const FIREFOX = path.join(__dirname, "firefox");
const FIREFOX_XPI_DIR = path.join(FIREFOX, "xpi");
const FIREFOX_XPI_PATH = path.join(FIREFOX_XPI_DIR, "libreget-firefox.xpi");

const SHARED = [
  "src/action-click.js",
  "src/action-feedback.js",
  "src/action-title.js",
  "src/background.js",
  "src/blocked-hosts.js",
  "src/bridge-client.js",
  "src/capture-rules.js",
  "src/capture-store.js",
  "src/context-menu.js",
  "src/cookie-capture.js",
  "src/cookie-summary.js",
  "src/cookies-domains.json",
  "src/cookies.js",
  "src/deep-search-bridge.js",
  "src/deep-search-toggle.js",
  "src/deep-search.js",
  "src/detect.js",
  "src/format-size.js",
  "src/h264-toggle.js",
  "src/h264ify-60.js",
  "src/h264ify.js",
  "src/header-allowlist.js",
  "src/hls-grouping.js",
  "src/hls-size.js",
  "src/media-list.js",
  "src/media-signature.js",
  "src/media-sniffer.js",
  "src/open-app-toggle.js",
  "src/send-via-scheme.js",
  "src/sniffer-filters.js",
  "src/sniffer-storage.js",
  "src/sniffer-toggle.js",
  "src/synthetic-manifest.js",
  "src/track-pairing.js",
  "popup/popup.js",
  "popup/popup.css",
  "popup/popup.html",
  "pages/error.html",
  "pages/error.css",
  "pages/error.js",
  "pages/error-content.js",
  "pages/options.html",
  "pages/options.css",
  "pages/options.js",
];

const SHARED_DIRS = ["_locales", "icons"];

function copyFile(rel) {
  const from = path.join(CHROME, rel);
  const to = path.join(FIREFOX, rel);
  if (!fs.existsSync(from)) {
    console.warn(`[skip] missing in chrome: ${rel}`);
    return { changed: false, same: false, skipped: true };
  }
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const a = fs.readFileSync(from);
  if (fs.existsSync(to)) {
    const b = fs.readFileSync(to);
    if (a.equals(b)) return { changed: false, same: true, skipped: false };
  }
  fs.writeFileSync(to, a);
  return { changed: true, same: false, skipped: false };
}

function copyDirRecursive(relDir) {
  const from = path.join(CHROME, relDir);
  const to = path.join(FIREFOX, relDir);
  if (!fs.existsSync(from)) return { changed: 0, same: 0 };
  let changed = 0;
  let same = 0;
  const walk = (srcDir, dstDir) => {
    fs.mkdirSync(dstDir, { recursive: true });
    for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
      const srcPath = path.join(srcDir, entry.name);
      const dstPath = path.join(dstDir, entry.name);
      if (entry.isDirectory()) {
        walk(srcPath, dstPath);
      } else if (entry.isFile()) {
        const a = fs.readFileSync(srcPath);
        if (fs.existsSync(dstPath)) {
          const b = fs.readFileSync(dstPath);
          if (a.equals(b)) {
            same++;
            continue;
          }
        }
        fs.writeFileSync(dstPath, a);
        changed++;
      }
    }
  };
  walk(from, to);
  return { changed, same };
}

let totalChanged = 0;
let totalSame = 0;

for (const rel of SHARED) {
  const r = copyFile(rel);
  if (r.changed) {
    console.log(`[copy] ${rel}`);
    totalChanged++;
  } else if (r.same) {
    totalSame++;
  }
}

for (const rel of SHARED_DIRS) {
  const r = copyDirRecursive(rel);
  if (r.changed > 0) console.log(`[copy] ${rel}/ (${r.changed} file(s))`);
  totalChanged += r.changed;
  totalSame += r.same;
}

function crc32(buf) {
  if (typeof zlib.crc32 === "function") return zlib.crc32(buf) >>> 0;
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Pack browser-extension/firefox/ (excluding xpi/) into a deterministic ZIP/XPI
 * with forward-slash paths so Firefox Developer Edition / Nightly / ESR users
 * can install the add-on permanently via about:addons.
 */
function buildFirefoxXpi() {
  const entries = [];
  const walk = (dir, relBase = "") => {
    const items = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name, "en"),
    );
    for (const entry of items) {
      if (relBase === "" && entry.name === "xpi") continue;
      if (entry.name === ".DS_Store" || entry.name === "Thumbs.db") continue;
      const fullPath = path.join(dir, entry.name);
      const zipPath = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(fullPath, zipPath);
      } else if (entry.isFile()) {
        entries.push({ zipPath, data: fs.readFileSync(fullPath) });
      }
    }
  };
  walk(FIREFOX);

  const localParts = [];
  const centralParts = [];
  let offset = 0;
  // Fixed DOS timestamp (2026-01-01 00:00:00) for reproducible builds.
  const dosTime = 0;
  const dosDate = ((2026 - 1980) << 9) | (1 << 5) | 1;

  for (const { zipPath, data } of entries) {
    const nameBuf = Buffer.from(zipPath, "utf8");
    const checksum = crc32(data);
    const compressed = zlib.deflateRawSync(data, { level: 9 });
    const useDeflate = compressed.length < data.length;
    const body = useDeflate ? compressed : data;
    const method = useDeflate ? 8 : 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBuf, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);

    offset += local.length + nameBuf.length + body.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  const xpiBuf = Buffer.concat([...localParts, centralDir, eocd]);
  fs.mkdirSync(FIREFOX_XPI_DIR, { recursive: true });
  const prev = fs.existsSync(FIREFOX_XPI_PATH) ? fs.readFileSync(FIREFOX_XPI_PATH) : null;
  if (!prev || !prev.equals(xpiBuf)) {
    fs.writeFileSync(FIREFOX_XPI_PATH, xpiBuf);
    console.log(`[xpi] built ${path.relative(__dirname, FIREFOX_XPI_PATH)} (${entries.length} files, ${xpiBuf.length} bytes)`);
  } else {
    console.log(`[xpi] ${path.relative(__dirname, FIREFOX_XPI_PATH)} is already up to date.`);
  }
}

buildFirefoxXpi();

console.log(`\nSynced chrome → firefox: ${totalChanged} changed, ${totalSame} already identical.`);
console.log(`Note: manifest.json is intentionally per-browser and not synced.`);
