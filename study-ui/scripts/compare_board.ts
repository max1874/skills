#!/usr/bin/env node
// Renders a single labelled side-by-side comparison board ([Before | Reference | Built])
// so UI changes are always reviewed in one image rather than flipping between files.
// Zero npm dependencies; runs on Node 22.18+ (macOS CoreGraphics via swift).

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

function usage(): never {
  console.log('Usage: node scripts/compare_board.ts <out.png> --cols "Old,Ref,New" [--title "..."] <img1> <img2> ...')
  process.exit(0)
}

function main() {
  const argv = process.argv.slice(2)
  if (!argv.length || argv.includes('-h') || argv.includes('--help')) usage()
  const outPath = argv[0]
  let title = 'UI Comparison'
  let cols: string[] = []
  const images: string[] = []

  for (let i = 1; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--cols' && argv[i + 1]) cols = argv[++i].split(',').map((s) => s.trim())
    else if (a === '--title' && argv[i + 1]) title = argv[++i]
    else images.push(argv[i])
  }

  if (!images.length || cols.length !== images.length) {
    console.error('Number of --cols labels must match the number of image paths.')
    process.exit(1)
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  const payload = JSON.stringify({ outPath, title, cols, images })

  const swift = `
import AppKit
import Foundation

struct Input: Decodable {
  let outPath: String
  let title: String
  let cols: [String]
  let images: [String]
}

guard let raw = ProcessInfo.processInfo.environment["COMPARE_PAYLOAD"]?.data(using: .utf8) else {
  fputs("Missing COMPARE_PAYLOAD\\n", stderr)
  exit(1)
}
let input = try JSONDecoder().decode(Input.self, from: raw)
let loaded = input.images.compactMap { NSImage(contentsOfFile: $0) }
guard loaded.count == input.images.count, let first = loaded.first else {
  fputs("Failed to load one or more input images.\\n", stderr)
  exit(1)
}

let aspect = first.size.height / max(1, first.size.width)
let colW = aspect > 1.3 ? 340 : 540
let imgH = Int(CGFloat(colW) * aspect)
let pad = 24, gap = 18, headerH = 44, topTitleH = 44
let totalW = pad * 2 + loaded.count * colW + (loaded.count - 1) * gap
let totalH = pad * 2 + topTitleH + headerH + imgH

let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: totalW, pixelsHigh: totalH, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)!

NSColor(calibratedRed: 0.06, green: 0.06, blue: 0.065, alpha: 1).setFill()
NSBezierPath(rect: NSRect(x: 0, y: 0, width: totalW, height: totalH)).fill()

let titleAttr: [NSAttributedString.Key: Any] = [
  .font: NSFont.systemFont(ofSize: 22, weight: .bold),
  .foregroundColor: NSColor.white
]
NSString(string: input.title).draw(at: NSPoint(x: pad, y: totalH - pad - 28), withAttributes: titleAttr)

let colAttr: [NSAttributedString.Key: Any] = [
  .font: NSFont.systemFont(ofSize: 16, weight: .semibold),
  .foregroundColor: NSColor(calibratedRed: 0.85, green: 0.87, blue: 0.88, alpha: 1)
]

for (i, img) in loaded.enumerated() {
  let x = pad + i * (colW + gap)
  NSString(string: input.cols[i]).draw(at: NSPoint(x: x + 4, y: pad + imgH + 12), withAttributes: colAttr)
  let rect = NSRect(x: x, y: pad, width: colW, height: imgH)
  let clip = NSBezierPath(roundedRect: rect, xRadius: aspect > 1.3 ? 32 : 14, yRadius: aspect > 1.3 ? 32 : 14)
  NSGraphicsContext.saveGraphicsState()
  clip.addClip()
  img.draw(in: rect)
  NSGraphicsContext.restoreGraphicsState()
  NSColor.white.withAlphaComponent(0.16).setStroke()
  clip.lineWidth = 1.2
  clip.stroke()
}
NSGraphicsContext.restoreGraphicsState()
try rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: input.outPath))
print("Wrote \\(input.outPath) (\\(totalW)x\\(totalH))")
`
  const out = execFileSync('swift', ['-'], {
    input: swift,
    env: { ...process.env, COMPARE_PAYLOAD: payload },
    encoding: 'utf8',
  })
  console.log(out.trim())
}

main()
