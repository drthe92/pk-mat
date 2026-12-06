#!/usr/bin/env node
/**
 * render.ts — print-test-001: sinh 9 HTML + 9 PDF A4 từ đúng printEngine hiện
 * tại (buildMedicalRecordHtml / buildGlassesRxHtml / buildPrescriptionHtml).
 *
 * - KHÔNG vẽ lại layout; chỉ gọi builder của `src/core/printEngine`.
 * - PDF in bằng Chromium headless, khổ A4 + lề lấy nguyên từ @page CSS của
 *   printEngine (không truyền lề riêng).
 * - HTML lưu cạnh PDF để đối chiếu. File nằm ở `print-test/` root repo và
 *   KHÔNG commit (artifact in thử).
 *
 * Chạy: npx tsx scripts/print-test/render.ts
 * (chạy tuần tự từng file, không song song)
 */

import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import {
  buildGlassesRxHtml,
  buildMedicalRecordHtml,
  buildPrescriptionHtml,
} from '../../src/core/printEngine/index.ts'
import { printTestCases } from './seed.ts'
import type { PrintTestCase } from './seed.ts'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../..')
const OUT_DIR = join(REPO_ROOT, 'print-test')

interface DocSpec {
  suffix: string
  build: (testCase: PrintTestCase) => string
}

const DOCS: DocSpec[] = [
  { suffix: 'benh-an', build: (c) => buildMedicalRecordHtml(c.medical) },
  { suffix: 'don-kinh', build: (c) => buildGlassesRxHtml(c.glasses) },
  { suffix: 'don-thuoc', build: (c) => buildPrescriptionHtml(c.prescription) },
]

/** Các thư viện hệ thống đi kèm Playwright trên máy này (nếu có). */
function playwrightLibDirs(): string[] {
  const root = '/tmp/opencode/pw/libs'
  return [
    join(root, 'usr/lib/x86_64-linux-gnu'),
    join(root, 'lib/x86_64-linux-gnu'),
    join(root, 'usr/lib'),
  ].filter((dir) => existsSync(dir))
}

function headlessShellCandidates(): string[] {
  const cache = join(homedir(), '.cache/ms-playwright')
  if (!existsSync(cache)) return []
  return readdirSync(cache)
    .filter((name) => name.startsWith('chromium_headless_shell-'))
    .sort()
    .reverse()
    .flatMap((name) => [
      join(cache, name, 'chrome-headless-shell-linux64/chrome-headless-shell'),
      join(cache, name, 'chrome-linux/headless_shell'),
    ])
}

function fullChromiumCandidates(): string[] {
  const cache = join(homedir(), '.cache/ms-playwright')
  if (!existsSync(cache)) return []
  return readdirSync(cache)
    .filter((name) => /^chromium-\d+$/.test(name))
    .sort()
    .reverse()
    .flatMap((name) => [
      join(cache, name, 'chrome-linux64/chrome'),
      join(cache, name, 'chrome-linux/chrome'),
    ])
}

function findChromium(): string {
  const explicit = process.env.PRINT_CHROMIUM_BIN
  if (explicit) {
    if (!existsSync(explicit)) {
      throw new Error(`PRINT_CHROMIUM_BIN không tồn tại: ${explicit}`)
    }
    return explicit
  }
  const candidates = [
    '/snap/bin/chromium',
    ...headlessShellCandidates(),
    ...fullChromiumCandidates(),
  ]
  const found = candidates.find((path) => existsSync(path))
  if (!found) {
    throw new Error(
      'Không tìm thấy Chromium. Đặt PRINT_CHROMIUM_BIN=/duong/dan/chromium.',
    )
  }
  return found
}

function chromiumEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env }
  const libs = playwrightLibDirs()
  if (libs.length > 0) {
    env.LD_LIBRARY_PATH = [...libs, env.LD_LIBRARY_PATH ?? '']
      .filter(Boolean)
      .join(':')
  }
  const fontsConf = '/tmp/opencode/pw/libs/etc/fonts'
  if (existsSync(fontsConf)) {
    env.FONTCONFIG_PATH = fontsConf
  }
  return env
}

/**
 * Bỏ script tự động `window.print()` khi load khỏi bản HTML đem đi in headless
 * (bấm in thủ công trong trình duyệt thật vẫn dùng HTML gốc). Không đổi CSS/lề.
 */
function withoutAutoPrint(html: string): string {
  return html.replace(/<script>[\s\S]*?<\/script>/i, '')
}

function printPdf(
  chromium: string,
  sourceHtml: string,
  pdfPath: string,
  tmpDir: string,
  fileStem: string,
): void {
  const printHtmlPath = join(tmpDir, `${fileStem}.print.html`)
  writeFileSync(printHtmlPath, sourceHtml, 'utf8')
  const args = [
    '--headless',
    '--no-sandbox',
    '--disable-gpu',
    '--hide-scrollbars',
    '--no-pdf-header-footer',
    '--virtual-time-budget=3000',
    `--print-to-pdf=${pdfPath}`,
    pathToFileURL(printHtmlPath).href,
  ]
  const result = spawnSync(chromium, args, {
    env: chromiumEnv(),
    encoding: 'utf8',
    timeout: 120_000,
  })
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || '').trim().split('\n').slice(-8).join('\n')
    throw new Error(
      `Chromium in thất bại (${fileStem}), exit=${String(result.status)}\n${detail}`,
    )
  }
  if (!existsSync(pdfPath)) {
    throw new Error(`Chromium không tạo PDF: ${pdfPath}`)
  }
  const size = statSync(pdfPath).size
  if (size <= 0) {
    throw new Error(`PDF rỗng: ${pdfPath}`)
  }
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true })
  const tmpDir = mkdtempSync(join(tmpdir(), 'pk-print-test-'))
  const chromium = findChromium()
  console.log(`Chromium: ${chromium}`)
  console.log(`Output:   ${OUT_DIR}`)
  console.log(`Cases:    ${printTestCases.length} × ${DOCS.length} giấy\n`)

  for (const testCase of printTestCases) {
    for (const doc of DOCS) {
      const stem = `${testCase.key}-${doc.suffix}`
      const html = doc.build(testCase)
      const htmlPath = join(OUT_DIR, `${stem}.html`)
      const pdfPath = join(OUT_DIR, `${stem}.pdf`)
      writeFileSync(htmlPath, html, 'utf8')
      printPdf(chromium, withoutAutoPrint(html), pdfPath, tmpDir, stem)
      const size = statSync(pdfPath).size
      console.log(`OK ${stem}: HTML ${html.length} ký tự → PDF ${size} bytes`)
    }
  }

  console.log(`\nXong ${printTestCases.length * DOCS.length} cặp HTML/PDF.`)
}

await main()
