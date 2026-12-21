#!/usr/bin/env node
// Pulls public App Store metadata, hi-res screenshots, and ScreensDesign MRR estimates
// for benchmark discovery before anyone installs an app on a real device.
// Zero npm dependencies; runs directly on Node 22.18+.

import fs from 'node:fs'
import path from 'node:path'

interface Args {
  outDir: string
  country: string
  queries: string[]
}

function parseArgs(argv: string[]): Args {
  let outDir = '/tmp/study-ui/discover'
  let country = 'us'
  const queries: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--out' && argv[i + 1]) outDir = argv[++i]
    else if (a === '--country' && argv[i + 1]) country = argv[++i]
    else if (a === '-h' || a === '--help') {
      console.log('Usage: node scripts/discover_appstore.ts <app-id-or-name>... [--country us] [--out /tmp/study-ui/discover]')
      process.exit(0)
    } else {
      queries.push(a)
    }
  }
  if (!queries.length) {
    console.error('Provide at least one App Store ID or search term.')
    process.exit(1)
  }
  return { outDir, country, queries }
}

async function fetchJson(url: string): Promise<any> {
  const res = await fetch(url, { headers: { 'user-agent': 'study-ui/1.0' } })
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
  return res.json()
}

async function lookupApp(q: string, country: string): Promise<any | null> {
  const isId = /^\d{6,}$/.test(q)
  const url = isId
    ? `https://itunes.apple.com/lookup?id=${q}&country=${country}`
    : `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&country=${country}&entity=software&limit=1`
  const data = await fetchJson(url)
  return data.results?.[0] ?? null
}

async function probeScreensDesign(trackName: string): Promise<{ slug: string; rev: string | null; screens: number | null } | null> {
  const slug = trackName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  const candidates = [slug, slug.split('-').slice(0, 3).join('-')]
  for (const s of [...new Set(candidates)]) {
    try {
      const res = await fetch(`https://screensdesign.com/apps/${s}/`, {
        headers: { 'user-agent': 'Mozilla/5.0' },
      })
      if (!res.ok) continue
      const html = await res.text()
      const title = html.match(/<title>([^<]+)<\/title>/i)?.[1] ?? ''
      const rev = title.match(/\$[0-9.,]+[kKmM]\/mo/)?.[0] ?? null
      const screens = Number(title.match(/(\d+)\s+Screens/i)?.[1] ?? 0) || null
      if (rev || screens) return { slug: s, rev, screens }
    } catch {
      // ignore optional enrichment failure
    }
  }
  return null
}

async function download(url: string, dest: string): Promise<void> {
  const res = await fetch(url)
  if (!res.ok) return
  const buf = Buffer.from(await res.arrayBuffer())
  fs.writeFileSync(dest, buf)
}

async function main() {
  const { outDir, country, queries } = parseArgs(process.argv.slice(2))
  fs.mkdirSync(outDir, { recursive: true })
  const catalog: any[] = []

  for (const q of queries) {
    const app = await lookupApp(q, country)
    if (!app) {
      console.error(`Not found: ${q}`)
      continue
    }
    const safeSlug = String(app.trackName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32)
    const sd = await probeScreensDesign(app.trackName)
    const shots: string[] = (app.screenshotUrls ?? []).slice(0, 4).map((u: string) =>
      u.replace(/\/\d+x\d+bb\.(png|jpg)$/, '/1290x2796bb.jpg'),
    )
    const saved: string[] = []
    for (let i = 0; i < Math.min(2, shots.length); i++) {
      const dest = path.join(outDir, `${safeSlug}_${i + 1}.jpg`)
      await download(shots[i], dest)
      saved.push(dest)
    }
    const entry = {
      slug: safeSlug,
      id: String(app.trackId),
      name: app.trackName,
      genre: app.primaryGenreName,
      price: app.formattedPrice,
      rating: Number(app.averageUserRating ?? 0).toFixed(2),
      ratings: app.userRatingCount ?? 0,
      mrr: sd?.rev ?? null,
      screensDesignScreens: sd?.screens ?? null,
      savedShots: saved,
      storeShots: shots,
    }
    catalog.push(entry)
    console.log(
      `${entry.name} (${entry.id}) | ${entry.price} | ${entry.rating}★ (${entry.ratings}) | MRR: ${entry.mrr ?? 'n/a'} | shots: ${saved.length}`,
    )
  }

  const catalogPath = path.join(outDir, 'catalog.json')
  fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2))
  console.log(`\nCatalog written: ${catalogPath}`)
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
