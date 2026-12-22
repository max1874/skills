#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const HELP = `Looks at, compares and packages app icons drawn as SVG (or PNG) files.

  icon.ts chart   -o DIR [--country us] [--search TERM] [--mac]
      Downloads the icons of today's top free apps, or of the apps found for TERM, with DIR/sheet.png to look at.
  icon.ts sheet   PICTURE... -o SHEET.png [--beside DIR]
      Draws each picture large and at 64, 32 and 16 pixels, then in a row with the icons of a chart folder.
  icon.ts package LIGHT DARK --icon PATH/AppIcon.icon
      Renders both at 1024 pixels into an Icon Composer document. With Xcode, also draws its looks beside it.

Pictures are square and full-bleed; the system rounds the corners.
Needs Node 22.18+ and Chrome (or CHROME_PATH). No packages, no network except for "chart".`;

const CHROMES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];
const ICTOOL = "/Applications/Xcode.app/Contents/Applications/Icon Composer.app/Contents/Executables/ictool";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}
const escape = (text: string) => text.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const file = (path: string) => (existsSync(path) ? path : fail(`no file ${path}`));

function screenshot(body: string, out: string, width: number, height: number, scale: number) {
  const chrome = CHROMES.find((path) => path && existsSync(path)) ?? fail("Chrome not found; set CHROME_PATH");
  const work = mkdtempSync(join(tmpdir(), "render-icon-"));
  try {
    const page = join(work, "page.html");
    writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;background:#e2e5ea;font:600 18px system-ui,sans-serif}img{display:block;flex:none}</style>${body}`);
    mkdirSync(dirname(resolve(out)), { recursive: true });
    rmSync(out, { force: true });
    const flags = ["--headless=new", "--no-first-run", "--mute-audio", "--hide-scrollbars", `--user-data-dir=${join(work, "profile")}`];
    const run = spawnSync(chrome, [...flags, `--force-device-scale-factor=${scale}`, `--window-size=${width},${height}`, `--screenshot=${resolve(out)}`, pathToFileURL(page).href], { timeout: 60_000, encoding: "utf8" });
    if (!existsSync(out)) fail(`Chrome made no picture\n${run.stderr ?? ""}`);
  } finally {
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
// As an <img>, each SVG keeps its own ids, so gradients of the same name do not mix.
const image = (path: string, size: number, rounded = true) => `<img src="${pathToFileURL(resolve(path)).href}" style="width:${size}px;height:${size}px;${rounded ? `border-radius:${size * 0.225}px` : ""}">`;

function sheet(pictures: string[], out: string, beside: string[]) {
  const columns = pictures.length === 4 ? 2 : Math.min(pictures.length, 3), tile = pictures.length > 4 ? 300 : 400, gap = 32;
  const width = Math.max(columns * tile + (columns + 1) * gap, beside.length ? (beside.length + pictures.length) * 76 + 90 : 0);
  const cells = pictures.map((path) => `<div>${image(path, tile)}<div style="display:flex;gap:14px;align-items:center;height:88px"><span style="flex:1;overflow:hidden;white-space:nowrap">${escape(basename(path).replace(/\.\w+$/, ""))}</span>${[64, 32, 16].map((size) => image(path, size)).join("")}</div></div>`);
  const middle = Math.floor(beside.length / 2);
  const row = [...beside.slice(0, middle), ...pictures, ...beside.slice(middle)].map((path) => image(path, 60)).join("");
  const strip = beside.length ? `<div style="display:flex;gap:16px;margin:0 ${gap}px;padding:18px;border-radius:26px;background:#cdd4dd">${row}</div>` : "";
  const height = gap + Math.ceil(pictures.length / columns) * (tile + 88 + 12) + (strip ? 96 + gap : 0);
  screenshot(`<div style="display:grid;grid-template-columns:repeat(${columns},${tile}px);gap:12px ${gap}px;padding:${gap}px ${gap}px 0">${cells.join("")}</div>${strip}`, out, width, height, 2);
  console.log(out);
}

// The store drops a connection now and then.
async function get(url: string): Promise<Response> {
  for (let left = 3; ; left--) {
    try {
      return await fetch(url);
    } catch (error) {
      if (left === 0) fail(`${url}: ${(error as Error).message}`);
      await new Promise((resume) => setTimeout(resume, 500));
    }
  }
}

const chartIcons = (dir: string) => readdirSync(dir).filter((name) => /^\d+\.png$/.test(name)).sort().map((name) => join(dir, name));

async function chart(out: string, country: string, search: string | undefined, mac: boolean) {
  const url = search
    ? `https://itunes.apple.com/search?${new URLSearchParams({ term: search, country, entity: mac ? "macSoftware" : "software", limit: "24" })}`
    : `https://rss.marketingtools.apple.com/api/v2/${country}/apps/top-free/100/apps.json`;
  const response = await get(url);
  if (!response.ok) fail(`${url} answered ${response.status}`);
  const data = await response.json();
  const apps: { name: string; art: string }[] = search
    ? data.results.map((app: any) => ({ name: app.trackName, art: app.artworkUrl512 }))
    : data.feed.results.map((app: any) => ({ name: app.name, art: app.artworkUrl100 }));
  if (!apps.length) fail("no apps found");
  mkdirSync(out, { recursive: true });
  for (const old of chartIcons(out)) rmSync(old);
  const all = apps.map((app, i) => ({ ...app, path: join(out, `${String(i + 1).padStart(3, "0")}.png`) })), waiting = [...all];
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let app; (app = waiting.shift()); ) {
      const art = await get(app.art.replace(/\/[^/]*$/, "/512x512bb.png"));
      if (art.ok) writeFileSync(app.path, Buffer.from(await art.arrayBuffer()));
      else console.error(`no icon for ${app.name}`);
    }
  }));
  const shown = all.filter((app) => existsSync(app.path)), columns = search ? 6 : 10;
  const cells = shown.map((app) => `<div style="width:150px;overflow:hidden;white-space:nowrap;font-weight:400;font-size:13px">${image(app.path, 150)}<div style="padding:6px 2px 0">${parseInt(basename(app.path))} ${escape(app.name)}</div></div>`);
  screenshot(`<div style="display:grid;grid-template-columns:repeat(${columns},150px);gap:18px;padding:28px">${cells.join("")}</div>`, join(out, "sheet.png"), columns * 168 + 38, Math.ceil(shown.length / columns) * 192 + 40, 1.5);
  console.log(join(out, "sheet.png"));
}

function packageIcon(light: string, dark: string, icon: string) {
  if (!icon.endsWith(".icon")) fail("--icon must name a .icon folder");
  if (existsSync(icon)) fail(`${icon} exists; move it away first`);
  const assets = join(icon, "Assets");
  mkdirSync(assets, { recursive: true });
  for (const [path, name] of [[light, "light.png"], [dark, "dark.png"]]) screenshot(image(path, 1024, false), join(assets, name), 1024, 1024, 1);
  if (readFileSync(join(assets, "light.png")).equals(readFileSync(join(assets, "dark.png")))) {
    rmSync(icon, { recursive: true });
    fail("the light and dark pictures are the same");
  }
  const layer = { name: "picture", glass: false, "image-name-specializations": [{ value: "light.png" }, { appearance: "dark", value: "dark.png" }] };
  const group = { layers: [layer], shadow: { kind: "none", opacity: 0 }, translucency: { enabled: false, value: 0.5 } };
  writeFileSync(join(icon, "icon.json"), JSON.stringify({ fill: "automatic", groups: [group], "supported-platforms": { squares: "shared" } }, null, 2) + "\n");
  console.log(icon);
  if (!existsSync(ICTOOL)) return console.log("Xcode's Icon Composer is not here, so its looks were not drawn");
  const work = mkdtempSync(join(tmpdir(), "render-icon-"));
  try {
    const looks = ["Default", "Dark", "ClearLight", "TintedDark"].map((look) => {
      const path = join(work, `${look}.png`);
      spawnSync(ICTOOL, [icon, "--export-image", "--output-file", path, "--platform", "macOS", "--rendition", look, "--width", "512", "--height", "512", "--scale", "1"]);
      return existsSync(path) ? path : fail(`Icon Composer could not draw the ${look} look`);
    });
    const out = icon.replace(/\.icon$/, "-looks.png");
    screenshot(`<div style="display:flex;gap:24px;padding:24px;background:#9aa3ad">${looks.map((path) => image(path, 300, false)).join("")}</div>`, out, 1320, 348, 1.5);
    console.log(out);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: "string", short: "o" }, help: { type: "boolean", short: "h" }, beside: { type: "string" }, icon: { type: "string" },
    country: { type: "string", default: "us" }, search: { type: "string" }, mac: { type: "boolean", default: false },
  },
});
const [command, ...inputs] = positionals;
if (values.help || !command) {
  console.log(HELP);
  process.exit(values.help ? 0 : 2);
}
const out = () => values.out ?? fail("say where to write with -o");
if (command === "chart") await chart(out(), values.country, values.search, values.mac);
else if (command === "sheet") {
  if (!inputs.length) fail("name the pictures to show");
  sheet(inputs.map(file), out(), values.beside ? chartIcons(values.beside).slice(0, 10) : []);
} else if (command === "package") {
  if (inputs.length !== 2) fail("name the light picture and the dark picture");
  packageIcon(file(inputs[0]), file(inputs[1]), values.icon ?? fail("say where with --icon"));
} else fail(`unknown command ${command}\n\n${HELP}`);
