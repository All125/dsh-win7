// css-compat.mjs — Chromium 109 build-time CSS fallback for color-mix().
// For every rule whose declarations use color-mix(), insert a duplicate rule
// immediately before it with each color-mix replaced by a static fallback:
//   - "in srgb, X N%, transparent" with N >= 50  -> transparent (overlays
//     would otherwise turn solid and cover content; dropping them is safe)
//   - any other mix (tints, borders, var-to-var) -> the first mixed color,
//     i.e. the plain token (Reasonix-style safe-first-color fallback)
// Chromium 111+ parses both and the later declaration wins; Chromium 109
// keeps the fallback. Run after every frontend dist rebuild.
import { readFileSync, writeFileSync } from 'node:fs'

const file = process.argv[2]
const source = readFileSync(file, 'utf8')

function fallbackFor(declaration) {
  const match = /color-mix\(\s*in\s+srgb\s*,\s*([^,]+?)\s+(-?[\d.]+)%\s*,\s*transparent\s*\)/.exec(declaration.value)
  if (match) {
    const percent = Number(match[2])
    if (percent >= 50) return 'transparent'
    return match[1].trim()
  }
  const generic = /color-mix\(\s*in\s+srgb\s*,\s*([^,]+?)\s*,/.exec(declaration.value)
  if (generic) return generic[1].trim()
  return null
}

function splitDeclarations(block) {
  const parts = []
  let depth = 0
  let start = 0
  for (let i = 0; i < block.length; i += 1) {
    const c = block[i]
    if (c === '(') depth += 1
    else if (c === ')') depth -= 1
    else if (c === ';' && depth === 0) {
      parts.push(block.slice(start, i + 1))
      start = i + 1
    }
  }
  if (start < block.length) parts.push(block.slice(start))
  return parts
}

// top-level rule scanner: selector + balanced body
function transform(css) {
  let out = ''
  let i = 0
  while (i < css.length) {
    const braceStart = css.indexOf('{', i)
    if (braceStart === -1) {
      out += css.slice(i)
      break
    }
    const selector = css.slice(i, braceStart)
    // balance braces (ignores braces inside strings/urls, none in this css)
    let depth = 0
    let braceEnd = -1
    for (let j = braceStart; j < css.length; j += 1) {
      if (css[j] === '{') depth += 1
      else if (css[j] === '}') {
        depth -= 1
        if (depth === 0) {
          braceEnd = j
          break
        }
      }
    }
    if (braceEnd === -1) {
      out += css.slice(i)
      break
    }
    const body = css.slice(braceStart + 1, braceEnd)
    if (body.includes('color-mix(') && !selector.includes('@')) {
      const declarations = splitDeclarations(body)
      const rewritten = []
      let hasFallback = false
      for (const declaration of declarations) {
        const colon = declaration.indexOf(':')
        if (colon > -1 && declaration.includes('color-mix(')) {
          const property = declaration.slice(0, colon).trim()
          const value = declaration.slice(colon + 1).replace(/;?\s*$/, '')
          const fallback = fallbackFor({ property, value })
          if (fallback !== null) {
            rewritten.push(`${property}:${fallback};`)
            hasFallback = true
          }
        }
        rewritten.push(declaration)
      }
      if (hasFallback) {
        // fallback rule first (Chromium 109), original rule after (the
        // parsed color-mix wins on Chromium 111+)
        out += `${selector}{${rewritten.join('')}}`
      }
      out += `${selector}{${body}}`
    } else if (body.includes('{') && body.includes('color-mix(')) {
      // nested at-rule (e.g. @media): recurse into body; keep the original
      // block after the fallback copy for the same cascade order
      const inner = transform(body)
      if (inner !== body) {
        out += `${selector}{${inner}}`
        out += `${selector}{${body}}`
      } else {
        out += `${selector}{${body}}`
      }
    } else {
      out += `${selector}{${body}}`
    }
    i = braceEnd + 1
  }
  return out
}

const transformed = transform(source)
if (transformed === source) {
  console.log('no color-mix fallbacks needed')
} else {
  writeFileSync(file, transformed)
  console.log('fallbacks inserted into', file)
}
