#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const HELP = `Renders app icons from a scene file (GLSL) by path tracing, in headless Chrome.

  icon.ts chart   -o DIR [--country us] [--search TERM] [--mac]
      Downloads the icons of today's top free apps, or of the apps found for TERM, with a sheet to look at.
  icon.ts draft   SCENE -o DIR [--variants 1,2,3,4] [--dark] [--keep PICTURE]... [--beside DIR] [--seconds 6]
      Renders each variant small and lays them out in DIR/sheet.png. --keep adds an earlier picture for comparison.
  icon.ts final   SCENE -o DIR --variant N [--seconds 45]
      Renders DIR/light.png and DIR/dark.png at 1024 pixels.
  icon.ts package DIR --icon PATH/AppIcon.icon
      Puts the two pictures into an Icon Composer document and renders a preview with Apple's tool, if Xcode has it.

Needs Node 22.18+ and Chrome (or CHROME_PATH). No packages, no network except for "chart".`;

const HERE = dirname(fileURLToPath(import.meta.url));
const CHROMES = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];
const ICTOOL = "/Applications/Xcode.app/Contents/Applications/Icon Composer.app/Contents/Executables/ictool";

type Item = { name: string; variant: number; dark: boolean; size: number; samples: number; seconds: number };
type Tile = { label: string; name?: string; path?: string };
type Sheet = { tiles: Tile[]; beside: string[]; columns: number };

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

// How bright a flat floor gets under the tracer's surroundings(), per channel. Dividing by it makes a
// backdrop come out in the colour the scene file names.
function floorLight(): number[] {
  const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const unit = (v: number[]) => v.map((x) => x / Math.hypot(...v));
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const key = unit([-0.35, 0.75, 0.55]), rim = unit([0.9, -0.1, 0.45]), sum = [0, 0, 0], n = 256;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const r = Math.sqrt((i + 0.5) / n), a = ((j + 0.5) / n) * 2 * Math.PI, d = [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)];
    const k = smooth(0.55, 0.95, dot(d, key)), s = smooth(0.75, 0.97, dot(d, rim));
    [0.62 + k * 3.1 + s * 0.9, 0.64 + k * 2.95 + s, 0.68 + k * 2.75 + s * 1.15].forEach((v, c) => (sum[c] += v / (n * n)));
  }
  return sum;
}

function tracer(scene: string): string {
  const source = readFileSync(scene, "utf8");
  for (const needed of ["float shape(", "Material material(", "vec3 backdrop("]) if (!source.includes(needed)) fail(`${scene} does not define ${needed}...)`);
  const defaults = [
    /\bFLOOR\s*=/.test(source) ? "" : "const float FLOOR = -.8;",
    /\bBACKLIGHT\s*=/.test(source) ? "" : "const vec3 BACKLIGHT = vec3(.92, .91, .89);",
    /float\s+lamp\s*\(/.test(source) ? "" : "float lamp(vec3 p) { return 1e3; }",
    /vec3\s+lampColor\s*\(/.test(source) ? "" : "vec3 lampColor() { return vec3(0); }",
  ];
  return readFileSync(join(HERE, "tracer.frag"), "utf8").replace("//SCENE", () => [...defaults, "#line 1", source].join("\n"));
}

// Runs the page once and saves what it posts back. Files outside the job are never served.
async function run(out: string, items: Item[], scene?: string, sheet?: Sheet): Promise<void> {
  const chromePath = CHROMES.find((path) => path && existsSync(path)) ?? fail("Chrome not found; set CHROME_PATH");
  mkdirSync(out, { recursive: true });
  const files: string[] = [];
  const serve = (path: string) => `/file/${files.push(resolve(path)) - 1}`;
  const job = {
    items,
    exposure: floorLight().map((v) => 1 / v),
    sheet: sheet && { ...sheet, tiles: sheet.tiles.map((t) => (t.path ? { ...t, path: serve(t.path) } : t)), beside: sheet.beside.map(serve) },
  };
  const pages: Record<string, [string, string | Buffer]> = {
    "/": ["text/html", readFileSync(join(HERE, "page.html"))],
    "/job.json": ["application/json", JSON.stringify(job)],
    "/tracer.frag": ["text/plain", scene ? tracer(scene) : ""],
    "/develop.frag": ["text/plain", readFileSync(join(HERE, "develop.frag"))],
  };
  const profile = mkdtempSync(join(tmpdir(), "render-icon-"));
  const { promise, resolve: succeed, reject } = Promise.withResolvers<void>();
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (request.method === "POST") {
      const body = Buffer.concat(await request.toArray());
      response.end();
      if (url.pathname === "/picture") {
        const name = url.searchParams.get("name")!;
        writeFileSync(join(out, `${name}.png`), body);
        console.log(`${join(out, name)}.png  ${url.searchParams.get("samples")} samples, ${url.searchParams.get("seconds")} s`);
      } else if (url.pathname === "/sheet") {
        writeFileSync(join(out, "sheet.png"), body);
        console.log(join(out, "sheet.png"));
      } else if (url.pathname === "/end") succeed();
      else reject(new Error(body.toString()));
      return;
    }
    const file = files[Number(url.pathname.match(/^\/file\/(\d+)$/)?.[1])];
    const page = file ? (["image/*", readFileSync(file)] as const) : pages[url.pathname];
    if (!page) return void response.writeHead(404).end();
    response.setHeader("content-type", page[0]);
    response.end(page[1]);
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const { port } = server.address() as { port: number };
  const flags = ["--headless=new", "--no-first-run", "--mute-audio", `--user-data-dir=${profile}`, ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])];
  const chrome = spawn(chromePath, [...flags, `http://127.0.0.1:${port}/`], { stdio: "ignore" });
  chrome.once("error", reject);
  const limit = 60 + items.reduce((sum, item) => sum + item.seconds * 1.5, 0);
  const timer = setTimeout(() => reject(new Error(`no answer from Chrome after ${limit} s`)), limit * 1000);
  try {
    await promise;
  } catch (error) {
    process.exitCode = 1;
    console.error((error as Error).message);
  } finally {
    clearTimeout(timer);
    server.closeAllConnections();
    server.close();
    if (chrome.exitCode === null && chrome.pid) await new Promise((gone) => { chrome.once("exit", gone); chrome.kill(); });
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  if (process.exitCode) process.exit();
}

const pngs = (dir: string) => readdirSync(dir).filter((f) => /^\d+-.*\.png$/.test(f)).sort().map((f) => join(dir, f));

async function chart(out: string, country: string, search: string | undefined, mac: boolean) {
  const url = search
    ? `https://itunes.apple.com/search?${new URLSearchParams({ term: search, country, entity: mac ? "macSoftware" : "software", limit: "24" })}`
    : `https://rss.marketingtools.apple.com/api/v2/${country}/apps/top-free/100/apps.json`;
  const response = await fetch(url);
  if (!response.ok) fail(`${url} answered ${response.status}`);
  const data = await response.json();
  const apps: { name: string; art: string }[] = search
    ? data.results.map((a: any) => ({ name: a.trackName, art: a.artworkUrl512 }))
    : data.feed.results.map((a: any) => ({ name: a.name, art: a.artworkUrl100 }));
  if (!apps.length) fail("no apps found");
  mkdirSync(out, { recursive: true });
  const queue = apps.map((app, i) => ({ ...app, path: join(out, `${String(i + 1).padStart(3, "0")}-icon.png`) }));
  const waiting = [...queue];
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let app; (app = waiting.shift()); ) {
      const art = await fetch(app.art.replace(/\/[^/]*$/, "/512x512bb.png"));
      if (art.ok) writeFileSync(app.path, Buffer.from(await art.arrayBuffer()));
      else console.error(`no icon for ${app.name}`);
    }
  }));
  const tiles = queue.filter((app) => existsSync(app.path)).map((app) => ({ path: app.path, label: `${parseInt(basename(app.path))} ${app.name}` }));
  await run(out, [], undefined, { tiles, beside: [], columns: search ? 6 : 10 });
}

function packageIcon(dir: string, icon: string) {
  const light = readFileSync(join(dir, "light.png")), dark = readFileSync(join(dir, "dark.png"));
  if (light.equals(dark)) fail("light.png and dark.png are the same picture");
  if (!icon.endsWith(".icon")) fail("--icon must name a .icon folder");
  if (existsSync(icon)) fail(`${icon} exists; move it away first`);
  mkdirSync(join(icon, "Assets"), { recursive: true });
  writeFileSync(join(icon, "Assets/light.png"), light);
  writeFileSync(join(icon, "Assets/dark.png"), dark);
  const layer = { name: "picture", glass: false, "image-name-specializations": [{ value: "light.png" }, { appearance: "dark", value: "dark.png" }] };
  const group = { layers: [layer], shadow: { kind: "none", opacity: 0 }, translucency: { enabled: false, value: 0.5 } };
  writeFileSync(join(icon, "icon.json"), JSON.stringify({ fill: "automatic", groups: [group], "supported-platforms": { squares: "shared" } }, null, 2) + "\n");
  console.log(icon);
  if (!existsSync(ICTOOL)) return console.log("Xcode's Icon Composer is not here, so no preview was rendered");
  for (const look of ["Default", "Dark", "ClearLight", "TintedDark"]) {
    const preview = join(dir, `preview-${look}.png`);
    rmSync(preview, { force: true });
    spawnSync(ICTOOL, [icon, "--export-image", "--output-file", preview, "--platform", "macOS", "--rendition", look, "--width", "512", "--height", "512", "--scale", "1"]);
    if (!existsSync(preview)) fail(`Icon Composer could not render the ${look} look of ${icon}`);
    console.log(preview);
  }
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: "string", short: "o" }, help: { type: "boolean", short: "h" },
    country: { type: "string", default: "us" }, search: { type: "string" }, mac: { type: "boolean", default: false },
    variants: { type: "string", default: "1,2,3,4" }, variant: { type: "string" }, dark: { type: "boolean", default: false },
    keep: { type: "string", multiple: true, default: [] }, beside: { type: "string" }, seconds: { type: "string" }, icon: { type: "string" },
  },
});
const [command, input] = positionals;
if (values.help || !command) {
  console.log(HELP);
  process.exit(values.help ? 0 : 2);
}
const out = () => values.out ?? fail("say where to write with -o DIR");
const scene = () => (input && existsSync(input) ? input : fail(`no scene file ${input ?? ""}`));
if (command === "chart") await chart(out(), values.country, values.search, values.mac);
else if (command === "draft") {
  const variants = values.variants.split(",").map(Number);
  const items = variants.map((variant) => ({ name: String(variant), variant, dark: values.dark, size: 512, samples: 400, seconds: Number(values.seconds ?? 6) }));
  const kept = values.keep.map((path) => ({ label: basename(path, ".png"), path }));
  const beside = values.beside ? pngs(values.beside).slice(0, 10) : [];
  await run(out(), items, scene(), { tiles: [...kept, ...items.map((i) => ({ label: i.name, name: i.name }))], beside, columns: 0 });
} else if (command === "final") {
  const variant = Number(values.variant ?? fail("say which --variant"));
  await run(out(), [false, true].map((dark) => ({ name: dark ? "dark" : "light", variant, dark, size: 1024, samples: 1500, seconds: Number(values.seconds ?? 45) })), scene());
} else if (command === "package") packageIcon(input ?? fail("say which folder holds light.png and dark.png"), values.icon ?? fail("say where with --icon"));
else fail(`unknown command ${command}\n\n${HELP}`);
