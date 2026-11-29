import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createReadStream, existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'

const argDir = process.argv[2]
if (!argDir) {
  console.error('Usage: node scripts/seal-package.mjs <package-dir>')
  process.exit(1)
}
const PKG_DIR = resolve(argDir)
if (!existsSync(PKG_DIR)) {
  console.error('Directory not found:', PKG_DIR)
  process.exit(1)
}
const BASE_DIR = dirname(PKG_DIR)
const PKG_NAME = basename(PKG_DIR)
const SUMS_PATH = `${PKG_DIR}/SHA256SUMS.txt`
const ZIP_NAME = `${PKG_NAME}.zip`
const ZIP_PATH = `${BASE_DIR}/${ZIP_NAME}`
const ZIP_SHA_PATH = `${ZIP_PATH}.sha256`

function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex')
}

const files = []
const badNames = []
let maxRelLen = 0
let maxRelPath = ''

function walk(dir) {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, ent.name)
    const rel = relative(PKG_DIR, p).replace(/\\/g, '/')
    if (ent.name === '.mimosa' || ent.name.endsWith('.log') || ent.name.endsWith('.tmp')) {
      badNames.push(rel)
    }
    if (ent.isDirectory()) {
      walk(p)
    } else if (rel !== 'SHA256SUMS.txt') {
      files.push({ abs: p, rel })
      if (rel.length > maxRelLen) {
        maxRelLen = rel.length
        maxRelPath = rel
      }
    }
  }
}

walk(PKG_DIR)
files.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0))

if (badNames.length > 0) {
  throw new Error('Disallowed temp/log/.mimosa files found: ' + badNames.join(', '))
}
const vmAbsLen = `C:/dsh/${PKG_NAME}/`.length + maxRelLen
console.log(`Scanned ${files.length} files. maxRelLen=${maxRelLen} (C:\\dsh\\${PKG_NAME}\\+max=${vmAbsLen}): ${maxRelPath}`)
if (vmAbsLen >= 260) {
  throw new Error(`Path length ${vmAbsLen} exceeds MAX_PATH (260)`)
}

const lines = []
for (const f of files) {
  lines.push(`${sha256File(f.abs)} *${f.rel}`)
}
writeFileSync(SUMS_PATH, lines.join('\n') + '\n', 'utf8')
console.log(`Wrote ${lines.length} entries to ${SUMS_PATH}`)

// Verify SHA256SUMS.txt
const readLines = readFileSync(SUMS_PATH, 'utf8').trimEnd().split('\n')
if (readLines.length !== files.length) throw new Error('SHA256SUMS count mismatch')
for (const line of readLines) {
  const m = /^([0-9a-f]{64}) \*(.+)$/.exec(line)
  if (!m) throw new Error('Malformed SHA256SUMS line: ' + line)
  const actual = sha256File(`${PKG_DIR}/${m[2]}`)
  if (actual !== m[1]) throw new Error(`Checksum mismatch on ${m[2]}`)
}
console.log('Verified SHA256SUMS.txt: 100% pass')

// Create ZIP using System32 tar.exe (forward slashes, single top-level dir)
if (existsSync(ZIP_PATH)) rmSync(ZIP_PATH)
execFileSync('C:/Windows/System32/tar.exe', ['-a', '-cf', ZIP_PATH, '-C', BASE_DIR, PKG_NAME], { stdio: 'inherit' })

// Verify ZIP top-level structure and forward slashes
const zipList = execFileSync('C:/Windows/System32/tar.exe', ['-tf', ZIP_PATH], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  .trimEnd()
  .split(/\r?\n/)
const nonPrefixed = zipList.filter((e) => !e.startsWith(`${PKG_NAME}/`))
const backslashed = zipList.filter((e) => e.includes('\\'))
console.log(`ZIP entries: ${zipList.length}, non-prefixed: ${nonPrefixed.length}, backslashed: ${backslashed.length}`)
if (nonPrefixed.length > 0 || backslashed.length > 0) {
  throw new Error('Invalid zip entry paths detected')
}

const zipHash = createHash('sha256').update(readFileSync(ZIP_PATH)).digest('hex')
const zipStat = statSync(ZIP_PATH)
writeFileSync(ZIP_SHA_PATH, `${zipHash} *${ZIP_NAME}\n`, 'utf8')
console.log(`ZIP size: ${zipStat.size} bytes`)
console.log(`ZIP sha256: ${zipHash} *${ZIP_NAME}`)
