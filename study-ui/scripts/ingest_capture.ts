#!/usr/bin/env node
// Auto-ingests the newest screen recording or screenshot (no manual file path required),
// generates numbered 1fps contact sheets and optional 10fps motion strips for timing measurement,
// and composes clean zero-PII frames into source.png for extract-taste.
// Zero npm dependencies; requires ffmpeg/ffprobe (and swift on macOS for labelled sheets).

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

interface Args {
  dir: string
  file?: string
  outDir: string
  maxAgeMin: number
  motions: Array<{ start: number; duration: number }>
  compose?: number[]
  fromDir?: string
}

function parseArgs(argv: string[]): Args {
  const args: Args = {
    dir: path.join(os.homedir(), 'Downloads'),
    outDir: '/tmp/study-ui/capture',
    maxAgeMin: 60,
    motions: [],
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--dir' && argv[i + 1]) args.dir = argv[++i]
    else if (a === '--file' && argv[i + 1]) args.file = argv[++i]
    else if (a === '--out' && argv[i + 1]) args.outDir = argv[++i]
    else if (a === '--max-age-min' && argv[i + 1]) args.maxAgeMin = Number(argv[++i])
    else if (a === '--motion' && argv[i + 1]) {
      const [s, d] = argv[++i].split(':').map(Number)
      if (!Number.isNaN(s) && !Number.isNaN(d)) args.motions.push({ start: s, duration: d })
    } else if (a === '--compose' && argv[i + 1]) {
      args.compose = argv[++i].split(',').map((v) => Number(v.trim())).filter((n) => Number.isFinite(n) && n > 0)
    } else if (a === '--from' && argv[i + 1]) {
      args.fromDir = argv[++i]
    } else if (a === '-h' || a === '--help') {
      console.log(
        'Usage:\n' +
          '  node scripts/ingest_capture.ts --out <dir> [--dir ~/Downloads] [--file <path>] [--max-age-min 60] [--motion START:DUR]\n' +
          '  node scripts/ingest_capture.ts --compose 9,138,189 --from <ingest-dir> --out <path/source.png>',
      )
      process.exit(0)
    }
  }
  return args
}

const VIDEO_EXT = /\.(mp4|mov|m4v|webm)$/i
const IMAGE_EXT = /\.(png|jpe?g|webp|heic)$/i

function findLatestCapture(dir: string, maxAgeMin: number): string {
  const cutoff = Date.now() - maxAgeMin * 60_000
  const entries = fs
    .readdirSync(dir)
    .filter((n) => VIDEO_EXT.test(n) || IMAGE_EXT.test(n))
    .map((n) => {
      const full = path.join(dir, n)
      const st = fs.statSync(full)
      return { name: n, full, mtimeMs: st.mtimeMs, size: st.size }
    })
    .filter((e) => e.mtimeMs >= cutoff)
    .sort((a, b) => b.mtimeMs - a.mtimeMs)

  if (!entries.length) {
    throw new Error(`No recording or image found in ${dir} within the last ${maxAgeMin} minutes. Pass --file or raise --max-age-min.`)
  }
  // Prefer iOS screen recording names if tied within 2 minutes of newest file
  const newest = entries[0]
  const rec = entries.find((e) => /^(ScreenRecording|RPReplay)/i.test(e.name) && newest.mtimeMs - e.mtimeMs < 120_000)
  return (rec ?? newest).full
}

function inferScale(width: number, height: number): string {
  const short = Math.min(width, height)
  if (short >= 1100 && short <= 1400) return '@3x (modern iPhone)'
  if (short >= 740 && short <= 900) return '@2x (compact iPhone / small mobile)'
  if (short >= 2000) return '@2x (Retina desktop / tablet)'
  return '@1x or custom'
}

function buildContactSheetsMacOS(framesDir: string, outDir: string, count: number, labelUnit: 's' | 'ms', stepMs = 1000) {
  fs.mkdirSync(outDir, { recursive: true })
  const swift = `
import AppKit
import Foundation

let dir = CommandLine.arguments[1]
let outDir = CommandLine.arguments[2]
let count = Int(CommandLine.arguments[3])!
let unit = CommandLine.arguments[4]
let stepMs = Int(CommandLine.arguments[5])!

let files = try FileManager.default.contentsOfDirectory(atPath: dir).filter { $0.hasSuffix(".png") }.sorted()
let firstImg = NSImage(contentsOfFile: "\\(dir)/\\(files.first!)")!
let aspect = firstImg.size.height / max(1, firstImg.size.width)
let thumbW = aspect > 1.3 ? 160 : 240
let thumbH = Int(CGFloat(thumbW) * aspect)
let cols = aspect > 1.3 ? 10 : 6
let perSheet = cols * 6

let attrs: [NSAttributedString.Key: Any] = [
  .font: NSFont.monospacedSystemFont(ofSize: 18, weight: .bold),
  .foregroundColor: NSColor.yellow
]

var sheetIdx = 1
var offset = 0
while offset < min(count, files.count) {
  let slice = Array(files[offset..<min(min(count, files.count), offset + perSheet)])
  let rows = (slice.count + cols - 1) / cols
  let w = cols * thumbW, h = rows * thumbH
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)!
  NSColor.black.setFill()
  NSBezierPath(rect: NSRect(x: 0, y: 0, width: w, height: h)).fill()
  for (i, f) in slice.enumerated() {
    let col = i % cols, row = i / cols
    let x = col * thumbW, y = h - (row + 1) * thumbH
    NSImage(contentsOfFile: "\\(dir)/\\(f)")?.draw(in: NSRect(x: x + 2, y: y + 2, width: thumbW - 4, height: thumbH - 4))
    let globalIdx = offset + i
    let label = unit == "ms" ? "\\(globalIdx * stepMs)ms" : "\\(globalIdx + 1)s"
    NSColor.black.withAlphaComponent(0.78).setFill()
    NSBezierPath(rect: NSRect(x: x + 4, y: y + thumbH - 30, width: 76, height: 24)).fill()
    NSString(string: label).draw(at: NSPoint(x: x + 8, y: y + thumbH - 28), withAttributes: attrs)
  }
  NSGraphicsContext.restoreGraphicsState()
  let outPath = String(format: "%@/sheet_%02d.png", outDir, sheetIdx)
  try rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: outPath))
  print(outPath)
  sheetIdx += 1
  offset += perSheet
}
`
  const out = execFileSync('swift', ['-', framesDir, outDir, String(count), labelUnit, String(stepMs)], {
    input: swift,
    encoding: 'utf8',
  })
  return out.trim().split('\n').filter(Boolean)
}

function composeSourceStrip(framePaths: string[], outPath: string) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  const swift = `
import AppKit
import Foundation

let outPath = CommandLine.arguments[1]
let paths = Array(CommandLine.arguments.dropFirst(2))
let imgs = paths.compactMap { NSImage(contentsOfFile: $0) }
guard let first = imgs.first else { exit(1) }
let aspect = first.size.height / max(1, first.size.width)
let w = aspect > 1.3 ? 300 : 480
let h = Int(CGFloat(w) * aspect)
let gap = 12, pad = 16
let totalW = pad * 2 + imgs.count * w + (imgs.count - 1) * gap
let totalH = pad * 2 + h

let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: totalW, pixelsHigh: totalH, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)!
NSColor(calibratedRed: 0.04, green: 0.04, blue: 0.04, alpha: 1).setFill()
NSBezierPath(rect: NSRect(x: 0, y: 0, width: totalW, height: totalH)).fill()
for (i, img) in imgs.enumerated() {
  let x = pad + i * (w + gap)
  let rect = NSRect(x: x, y: pad, width: w, height: h)
  let clip = NSBezierPath(roundedRect: rect, xRadius: 24, yRadius: 24)
  NSGraphicsContext.saveGraphicsState()
  clip.addClip()
  img.draw(in: rect)
  NSGraphicsContext.restoreGraphicsState()
  NSColor.white.withAlphaComponent(0.14).setStroke()
  clip.lineWidth = 1.5
  clip.stroke()
}
NSGraphicsContext.restoreGraphicsState()
try rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: outPath))
print("Composed \\(paths.count) frames -> \\(outPath) (\\(totalW)x\\(totalH))")
`
  const out = execFileSync('swift', ['-', outPath, ...framePaths], { input: swift, encoding: 'utf8' })
  console.log(out.trim())
}

function main() {
  const args = parseArgs(process.argv.slice(2))

  if (args.compose && args.compose.length) {
    if (!args.fromDir) throw new Error('--compose requires --from <ingest-dir>')
    const framesDir = path.join(args.fromDir, 'frames1fps')
    const chosen = args.compose.map((sec) => {
      const p = path.join(framesDir, `f-${String(sec).padStart(3, '0')}.png`)
      if (!fs.existsSync(p)) throw new Error(`Frame not found: ${p}`)
      return p
    })
    composeSourceStrip(chosen, args.outDir)
    return
  }

  const src = args.file ?? findLatestCapture(args.dir, args.maxAgeMin)
  fs.mkdirSync(args.outDir, { recursive: true })
  const ext = path.extname(src).toLowerCase()
  const localCopy = path.join(args.outDir, `capture${ext}`)
  fs.copyFileSync(src, localCopy)
  console.log(`Source: ${src}`)
  console.log(`Copied: ${localCopy}`)

  if (IMAGE_EXT.test(src)) {
    const info = execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', localCopy], { encoding: 'utf8' })
    const w = Number(info.match(/pixelWidth:\s*(\d+)/)?.[1] ?? 0)
    const h = Number(info.match(/pixelHeight:\s*(\d+)/)?.[1] ?? 0)
    console.log(`Image: ${w}x${h} · inferred scale: ${inferScale(w, h)}`)
    return
  }

  const probeRaw = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration,size', '-show_entries', 'stream=width,height,r_frame_rate,codec_name', '-of', 'json', localCopy],
    { encoding: 'utf8' },
  )
  const probe = JSON.parse(probeRaw)
  const vStream = (probe.streams ?? []).find((s: any) => s.width && s.height) ?? {}
  const duration = Number(probe.format?.duration ?? 0)
  console.log(`Video: ${vStream.width}x${vStream.height} @ ${vStream.r_frame_rate} · ${duration.toFixed(1)}s · inferred scale: ${inferScale(vStream.width ?? 0, vStream.height ?? 0)}`)

  const framesDir = path.join(args.outDir, 'frames1fps')
  fs.mkdirSync(framesDir, { recursive: true })
  execFileSync('ffmpeg', ['-y', '-i', localCopy, '-vf', 'fps=1', path.join(framesDir, 'f-%03d.png')], { stdio: 'ignore' })
  const frameCount = fs.readdirSync(framesDir).filter((f) => f.endsWith('.png')).length
  console.log(`Extracted ${frameCount} frames (1fps) into ${framesDir}`)

  const sheets = buildContactSheetsMacOS(framesDir, path.join(args.outDir, 'sheets'), frameCount, 's', 1000)
  console.log('Contact sheets (inspect and exclude PII/onboarding-only frames):')
  for (const s of sheets) console.log(`  ${s}`)

  for (const m of args.motions) {
    const mDir = path.join(args.outDir, `motion_${m.start}s_${m.duration}s`)
    fs.mkdirSync(mDir, { recursive: true })
    execFileSync(
      'ffmpeg',
      ['-y', '-ss', String(m.start), '-t', String(m.duration), '-i', localCopy, '-vf', 'fps=10,scale=300:-1', path.join(mDir, 'm-%03d.png')],
      { stdio: 'ignore' },
    )
    const mCount = fs.readdirSync(mDir).filter((f) => f.endsWith('.png')).length
    const mSheets = buildContactSheetsMacOS(mDir, path.join(args.outDir, 'sheets', `motion_${m.start}s`), mCount, 'ms', 100)
    console.log(`Motion strip (${m.start}s +${m.duration}s @ 10fps): ${mSheets.join(', ')}`)
  }
}

main()
