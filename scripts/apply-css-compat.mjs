import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'

const argRoot = process.argv[2]
if (!argRoot) {
  console.error('Usage: node scripts/apply-css-compat.mjs <runtime/node_modules[@deepseek-ai]>')
  process.exit(1)
}
const resolved = resolve(argRoot)
const root = basename(resolved) === '@deepseek-ai' ? resolved : join(resolved, '@deepseek-ai')
if (!existsSync(root)) {
  console.error('Directory not found:', root)
  process.exit(1)
}

function splitTopLevelCommas(str) {
  const args = []
  let depth = 0
  let inStr = null
  let esc = false
  let start = 0
  for (let i = 0; i < str.length; i++) {
    const c = str[i]
    if (esc) { esc = false; continue }
    if (inStr) {
      if (c === '\\') esc = true
      else if (c === inStr) inStr = null
      continue
    }
    if (c === '"' || c === "'") { inStr = c; continue }
    if (c === '(') depth++
    else if (c === ')') depth--
    else if (c === ',' && depth === 0) {
      args.push(str.slice(start, i).trim())
      start = i + 1
    }
  }
  args.push(str.slice(start).trim())
  return args
}

function parseColorArg(arg) {
  const endPct = arg.match(/^(.*?)\s+(-?[\d.]+)%\s*$/)
  if (endPct) return { color: endPct[1].trim(), pct: Number(endPct[2]) }
  const startPct = arg.match(/^(-?[\d.]+)%\s+(.*)$/)
  if (startPct) return { color: startPct[2].trim(), pct: Number(startPct[1]) }
  return { color: arg.trim(), pct: null }
}

function shouldTransparentFallback(propName, pct) {
  const lower = propName.toLowerCase()
  if (lower === 'color' || lower.startsWith('border') || lower.startsWith('outline')) {
    return false
  }
  if (lower === 'background' || lower === 'background-color' || /^--.*(?:bg|fill|scrim|empty)/.test(lower)) {
    return pct >= 50 || pct <= 25
  }
  // e.g. box-shadow, gradients, other custom vars
  if (lower === 'box-shadow') {
    // Backdrop scrims (>= 50% bg color) or very subtle glows (<= 15%) -> transparent; focus rings (< 50%?) wait:
    return pct === 58 || pct <= 20
  }
  return pct >= 50
}

function resolveColorMixExpr(innerArgsStr, propName) {
  const preResolved = replaceCssFunctions(innerArgsStr, propName)
  const parts = splitTopLevelCommas(preResolved)
  if (parts.length < 3) return null
  const a1 = parseColorArg(parts[1])
  const a2 = parseColorArg(parts.slice(2).join(', '))

  if (a2.color === 'transparent') {
    const p1 = a1.pct ?? (a2.pct != null ? 100 - a2.pct : 50)
    return shouldTransparentFallback(propName, p1) ? 'transparent' : a1.color
  }
  if (a1.color === 'transparent') {
    const p2 = a2.pct ?? (a1.pct != null ? 100 - a1.pct : 50)
    return shouldTransparentFallback(propName, p2) ? 'transparent' : a2.color
  }

  const w1 = a1.pct ?? (a2.pct != null ? 100 - a2.pct : 50)
  const w2 = a2.pct ?? (a1.pct != null ? 100 - a1.pct : 50)
  return w2 > w1 ? a2.color : a1.color
}

function findMatchingParen(str, openIdx) {
  let depth = 0
  let inStr = null
  let esc = false
  for (let i = openIdx; i < str.length; i++) {
    const c = str[i]
    if (esc) { esc = false; continue }
    if (inStr) {
      if (c === '\\') esc = true
      else if (c === inStr) inStr = null
      continue
    }
    if (c === '"' || c === "'") { inStr = c; continue }
    if (c === '(') depth++
    else if (c === ')') {
      depth--
      if (depth === 0) return i
    }
  }
  return -1
}

function replaceCssFunctions(valueStr, propName) {
  let out = ''
  let i = 0
  while (i < valueStr.length) {
    const cmIdx = valueStr.indexOf('color-mix(', i)
    const ldIdx = valueStr.indexOf('light-dark(', i)
    let nextIdx = -1
    let kind = null
    if (cmIdx !== -1 && (ldIdx === -1 || cmIdx < ldIdx)) {
      nextIdx = cmIdx
      kind = 'color-mix'
    } else if (ldIdx !== -1) {
      nextIdx = ldIdx
      kind = 'light-dark'
    }
    if (nextIdx === -1) {
      out += valueStr.slice(i)
      break
    }
    if (nextIdx > 0 && /[a-zA-Z0-9_-]/.test(valueStr[nextIdx - 1])) {
      out += valueStr.slice(i, nextIdx + 1)
      i = nextIdx + 1
      continue
    }
    out += valueStr.slice(i, nextIdx)
    const openIdx = nextIdx + kind.length
    const closeIdx = findMatchingParen(valueStr, openIdx)
    if (closeIdx === -1) {
      out += valueStr.slice(nextIdx)
      break
    }
    const inner = valueStr.slice(openIdx + 1, closeIdx)
    if (kind === 'color-mix') {
      const resolved = resolveColorMixExpr(inner, propName)
      out += resolved ?? valueStr.slice(nextIdx, closeIdx + 1)
    } else {
      const args = splitTopLevelCommas(replaceCssFunctions(inner, propName))
      out += args[0] ?? valueStr.slice(nextIdx, closeIdx + 1)
    }
    i = closeIdx + 1
  }
  return out
}

function splitCssDeclarations(block) {
  const parts = []
  let depth = 0
  let inStr = null
  let inComment = false
  let esc = false
  let start = 0
  for (let i = 0; i < block.length; i++) {
    const c = block[i]
    if (inComment) {
      if (c === '*' && block[i + 1] === '/') { inComment = false; i++ }
      continue
    }
    if (esc) { esc = false; continue }
    if (inStr) {
      if (c === '\\') esc = true
      else if (c === inStr) inStr = null
      continue
    }
    if (c === '/' && block[i + 1] === '*') { inComment = true; i++; continue }
    if (c === '"' || c === "'") { inStr = c; continue }
    if (c === '(') depth++
    else if (c === ')') depth--
    else if (c === ';' && depth === 0) {
      parts.push(block.slice(start, i + 1))
      start = i + 1
    }
  }
  if (start < block.length) parts.push(block.slice(start))
  return parts
}

function transformCss(css, auditLog) {
  let out = ''
  let i = 0
  while (i < css.length) {
    if (css[i] === '/' && css[i + 1] === '*') {
      const endC = css.indexOf('*/', i + 2)
      if (endC === -1) { out += css.slice(i); break }
      out += css.slice(i, endC + 2)
      i = endC + 2
      continue
    }
    const braceStart = css.indexOf('{', i)
    if (braceStart === -1) {
      out += css.slice(i)
      break
    }
    const header = css.slice(i, braceStart)
    let depth = 0
    let inStr = null
    let inComment = false
    let esc = false
    let braceEnd = -1
    for (let j = braceStart; j < css.length; j++) {
      const c = css[j]
      if (inComment) {
        if (c === '*' && css[j + 1] === '/') { inComment = false; j++ }
        continue
      }
      if (esc) { esc = false; continue }
      if (inStr) {
        if (c === '\\') esc = true
        else if (c === inStr) inStr = null
        continue
      }
      if (c === '/' && css[j + 1] === '*') { inComment = true; j++; continue }
      if (c === '"' || c === "'") { inStr = c; continue }
      if (c === '{') depth++
      else if (c === '}') {
        depth--
        if (depth === 0) { braceEnd = j; break }
      }
    }
    if (braceEnd === -1) {
      out += css.slice(i)
      break
    }
    const body = css.slice(braceStart + 1, braceEnd)
    const hasFeature = body.includes('color-mix(') || body.includes('light-dark(')
    if (!hasFeature) {
      out += `${header}{${body}}`
    } else if (body.includes('{')) {
      const transformedInner = transformCss(body, auditLog)
      out += `${header}{${transformedInner}}`
    } else {
      const decls = splitCssDeclarations(body)
      const rewritten = []
      for (const decl of decls) {
        if (!decl.includes('color-mix(') && !decl.includes('light-dark(')) {
          rewritten.push(decl)
          continue
        }
        const colonIdx = decl.indexOf(':')
        if (colonIdx === -1) {
          rewritten.push(decl)
          continue
        }
        const leadingWs = decl.match(/^\s*/)[0]
        const prop = decl.slice(leadingWs.length, colonIdx).trim()
        const rawAfterColon = decl.slice(colonIdx + 1)
        const hasSemi = rawAfterColon.trimEnd().endsWith(';')
        const val = rawAfterColon.replace(/;\s*$/, '')
        const fallbackVal = replaceCssFunctions(val, prop)
        if (fallbackVal !== val && !fallbackVal.includes('color-mix(') && !fallbackVal.includes('light-dark(')) {
          const fallbackDecl = `${leadingWs}${prop}:${fallbackVal};`
          // Idempotent: if previous declaration is already a fallback for the same property, replace it
          if (rewritten.length > 0) {
            const prev = rewritten[rewritten.length - 1]
            const prevColon = prev.indexOf(':')
            if (prevColon > -1 && prev.slice(0, prevColon).trim() === prop && !prev.includes('color-mix(') && !prev.includes('light-dark(')) {
              rewritten[rewritten.length - 1] = fallbackDecl
            } else {
              rewritten.push(fallbackDecl)
            }
          } else {
            rewritten.push(fallbackDecl)
          }
          rewritten.push(hasSemi ? decl : `${leadingWs}${prop}:${val.trimEnd()}`)
          auditLog.push(`${prop}: ${val.trim()}  ==>  ${prop}:${fallbackVal}`)
        } else {
          rewritten.push(decl)
        }
      }
      out += `${header}{${rewritten.join('')}}`
    }
    i = braceEnd + 1
  }
  return out
}

function findMatchingBrace(s, openIdx) {
  let d = 0, inStr = null, esc = false
  for (let i = openIdx; i < s.length; i++) {
    const c = s[i]
    if (esc) { esc = false; continue }
    if (inStr) {
      if (c === '\\') esc = true
      else if (c === inStr) inStr = null
      continue
    }
    if (c === '"' || c === "'" || c === '`') { inStr = c; continue }
    if (c === '{') d++
    else if (c === '}') { d--; if (d === 0) return i }
  }
  return -1
}

function patchTemplateLiteralsInRange(blockSrc, auditLog) {
  let out = ''
  let i = 0
  while (i < blockSrc.length) {
    const m = /text\s*:\s*\(?[a-zA-Z0-9_$]*\)?\s*=>\s*`/g
    m.lastIndex = i
    const hit = m.exec(blockSrc)
    if (!hit) {
      out += blockSrc.slice(i)
      break
    }
    const tmplStart = hit.index + hit[0].length - 1
    let j = tmplStart + 1
    let esc = false
    let tmplEnd = -1
    for (; j < blockSrc.length; j++) {
      const c = blockSrc[j]
      if (esc) { esc = false; continue }
      if (c === '\\') { esc = true; continue }
      if (c === '$' && blockSrc[j + 1] === '{') {
        throw new Error('Unexpected interpolation in stylesheet template')
      }
      if (c === '`') { tmplEnd = j; break }
    }
    if (tmplEnd === -1) throw new Error('Unclosed template literal')
    out += blockSrc.slice(i, tmplStart + 1)
    const rawCss = blockSrc.slice(tmplStart + 1, tmplEnd)
    const transformedCss = transformCss(rawCss, auditLog)
    out += transformedCss
    i = tmplEnd
  }
  return out
}

const allAudits = []
let filesModified = 0

for (const pkg of readdirSync(root)) {
  const libDir = `${root}/${pkg}/lib`
  if (!existsSync(libDir)) continue
  for (const f of readdirSync(libDir)) {
    if (!f.startsWith('client') || !f.endsWith('.js')) continue
    const filePath = `${libDir}/${f}`
    const orig = readFileSync(filePath, 'utf8')
    const re = /stylesheets\s*:\s*\{/g
    let out = ''
    let pos = 0
    let match
    while ((match = re.exec(orig)) !== null) {
      const openIdx = orig.indexOf('{', match.index)
      const closeIdx = findMatchingBrace(orig, openIdx)
      if (closeIdx === -1) throw new Error(`Unclosed stylesheets in ${pkg}/${f}`)
      out += orig.slice(pos, openIdx)
      const block = orig.slice(openIdx, closeIdx + 1)
      out += patchTemplateLiteralsInRange(block, allAudits)
      pos = closeIdx + 1
      re.lastIndex = pos
    }
    out += orig.slice(pos)

    if (pkg === 'dsh-client-ui-sidebar-documentpreview' && f === 'client.pdf.js') {
      const target = 'popup.style.backgroundColor = `color-mix(in srgb, ${baseColor} 30%, white)`;'
      const repl = 'popup.style.backgroundColor = baseColor; popup.style.backgroundColor = `color-mix(in srgb, ${baseColor} 30%, white)`;'
      if (out.includes(target) && !out.includes(repl)) {
        out = out.replace(target, repl)
        allAudits.push('client.pdf.js inline style fallback: popup.style.backgroundColor = baseColor')
      }
    }

    if (out !== orig) {
      writeFileSync(filePath, out)
      filesModified++
      console.log('Updated CSS-in-JS:', `${pkg}/lib/${f}`)
    }
  }
}

{
  const rcPath = `${root}/dsh-client-remote-connection/lib/index.js`
  const orig = readFileSync(rcPath, 'utf8')
  let out = orig
  for (const constName of ['pageStyle', 'pairingStyles']) {
    const marker = `const ${constName} = \``
    const mIdx = out.indexOf(marker)
    if (mIdx === -1) throw new Error(`Missing ${marker} in dsh-client-remote-connection/lib/index.js`)
    const tmplStart = mIdx + marker.length - 1
    const tmplEnd = out.indexOf('`', tmplStart + 1)
    if (tmplEnd === -1) throw new Error(`Unclosed ${constName}`)
    const cssText = out.slice(tmplStart + 1, tmplEnd)
    if (cssText.includes('${')) throw new Error(`Interpolation in ${constName}`)
    const transformed = transformCss(cssText, allAudits)
    if (transformed !== cssText) {
      out = out.slice(0, tmplStart + 1) + transformed + out.slice(tmplEnd)
    }
  }
  if (out !== orig) {
    writeFileSync(rcPath, out)
    filesModified++
    console.log('Updated CSS templates:', 'dsh-client-remote-connection/lib/index.js')
  }
}

console.log(`Updated files in this pass: ${filesModified}, Declarations checked: ${allAudits.length}`)
