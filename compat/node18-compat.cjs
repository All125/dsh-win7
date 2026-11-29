// node18-compat.cjs — additive runtime shims that let the upstream dsh
// desktop host (built for Node 22/24) run on the Windows 7 fork of Node
// 18.20.2 (github.com/Alex313031/node18-win7).
//
// Loaded via `node --require` before the host's ESM entry. Every shim below
// only installs what the runtime lacks, never redefines an existing
// builtin, and stays additive: removing this file restores stock behaviour.
//
// Verified against node18-win7 18.20.2 on the build machine:
//   Promise.withResolvers  MISSING  (shimmed below; used across the host)
//   AbortSignal.any        present  (18.20 backport)
//   import.meta.resolve    present  (unflagged since 18.19)
//   fetch / structuredClone present
//   globalThis.crypto      MISSING  (shimmed below from node:crypto webcrypto)
//   ES2023 array/String    MISSING  (toReversed/toSorted/toSpliced/with,
//                                    isWellFormed/toWellFormed — shimmed below)
//   ES2024 Set methods     MISSING  (shimmed below; used across the host)
//   fs.globSync            build-patched at its single call site

'use strict'

if (typeof Promise.withResolvers !== 'function') {
  Object.defineProperty(Promise, 'withResolvers', {
    configurable: true,
    writable: true,
    value: function withResolvers() {
      const out = {}
      out.promise = new Promise(function (resolve, reject) {
        out.resolve = resolve
        out.reject = reject
      })
      return out
    },
  })
}

// Node 18 exposes WebCrypto only behind --experimental-global-webcrypto;
// Node 19+ ships it as a default global. The host's dsh-util-crypto reads
// globalThis.crypto.getRandomValues directly, so provide the standard
// webcrypto object when the global is absent.
if (typeof globalThis.crypto !== 'object' || globalThis.crypto === null) {
  try {
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      writable: true,
      value: require('node:crypto').webcrypto,
    })
  } catch {
    // webcrypto unavailable; downstream crypto use will fail loudly
  }
}

// Node 18 defines File on node:buffer without exposing it as a default global
// (Node 20+ exposes globalThis.File); undici 8 webidl references global File.
if (typeof globalThis.File !== 'function') {
  try {
    const bufferFile = require('node:buffer').File
    if (typeof bufferFile === 'function') {
      Object.defineProperty(globalThis, 'File', {
        configurable: true,
        writable: true,
        value: bufferFile,
      })
    }
  } catch {
    // File unavailable
  }
}

// ES2023 change-of-copy array methods ship in Node 20+; the host packages
// use them on hot paths (session creation calls snapshotEvents().toReversed()).
// Each returns a new array and never mutates the receiver.
if (typeof Array.prototype.toReversed !== 'function') {
  Object.defineProperty(Array.prototype, 'toReversed', {
    configurable: true,
    writable: true,
    value: function toReversed() {
      return Array.from(this).reverse()
    },
  })
  Object.defineProperty(Array.prototype, 'toSorted', {
    configurable: true,
    writable: true,
    value: function toSorted(compareFn) {
      return Array.from(this).sort(compareFn)
    },
  })
  Object.defineProperty(Array.prototype, 'toSpliced', {
    configurable: true,
    writable: true,
    value: function toSpliced(start, deleteCount) {
      const length = this.length >>> 0
      let s = start === undefined ? 0 : Number(start)
      if (Number.isNaN(s)) s = 0
      if (s < 0) s = Math.max(length + s, 0)
      else s = Math.min(s, length)
      let d = deleteCount === undefined ? length - s : Math.max(Number(deleteCount) || 0, 0)
      d = Math.min(d, length - s)
      const out = this.slice(0, s)
      for (let i = 2; i < arguments.length; i += 1) out.push(arguments[i])
      for (let i = s + d; i < length; i += 1) out.push(this[i])
      return out
    },
  })
  Object.defineProperty(Array.prototype, 'with', {
    configurable: true,
    writable: true,
    value: function with_(index, value) {
      const length = this.length >>> 0
      let i = Number(index)
      if (Number.isNaN(i)) i = 0
      if (i < 0) i = length + i
      if (i < 0 || i >= length) throw new RangeError('Invalid index : ' + String(index))
      const out = Array.from(this)
      out[i] = value
      return out
    },
  })
}

// ES2023 well-formedness String methods ship in Node 20+; 2 host files use them.
if (typeof String.prototype.isWellFormed !== 'function') {
  const isWellFormedUnit = function (code) {
    const lone = (code & 0xFC00) === 0xD800
    return !lone
  }
  Object.defineProperty(String.prototype, 'isWellFormed', {
    configurable: true,
    writable: true,
    value: function isWellFormed() {
      const s = String(this)
      for (let i = 0; i < s.length; i += 1) {
        const code = s.charCodeAt(i)
        if ((code & 0xFC00) === 0xD800) {
          const next = s.charCodeAt(i + 1)
          if (!(next >= 0xDC00 && next <= 0xDFFF)) return false
          i += 1
        }
      }
      return true
    },
  })
  Object.defineProperty(String.prototype, 'toWellFormed', {
    configurable: true,
    writable: true,
    value: function toWellFormed() {
      const s = String(this)
      let out = ''
      for (let i = 0; i < s.length; i += 1) {
        const code = s.charCodeAt(i)
        if ((code & 0xFC00) === 0xD800) {
          const next = s.charCodeAt(i + 1)
          if (next >= 0xDC00 && next <= 0xDFFF) {
            out += s[i] + s[i + 1]
            i += 1
          } else {
            out += '\uFFFD'
          }
        } else {
          out += s[i]
        }
      }
      return out
    },
  })
}

// ES2024 Set composition methods ship in Node 20.6+/22+; the host packages
// use them widely (execa, plugin-manager, session layers), so provide
// spec-faithful implementations here.
if (typeof Set.prototype.union !== 'function') {
  const asSet = (value) => {
    if (value instanceof Set) return value
    return new Set(value)
  }
  const defineSetMethod = (name, implementation) => {
    Object.defineProperty(Set.prototype, name, {
      configurable: true,
      writable: true,
      value: implementation,
    })
  }
  defineSetMethod('union', function union(other) {
    const result = new Set(this)
    for (const item of asSet(other)) result.add(item)
    return result
  })
  defineSetMethod('intersection', function intersection(other) {
    const that = asSet(other)
    const result = new Set()
    for (const item of this) if (that.has(item)) result.add(item)
    return result
  })
  defineSetMethod('difference', function difference(other) {
    const that = asSet(other)
    const result = new Set()
    for (const item of this) if (!that.has(item)) result.add(item)
    return result
  })
  defineSetMethod('symmetricDifference', function symmetricDifference(other) {
    const that = asSet(other)
    const result = new Set()
    for (const item of this) if (!that.has(item)) result.add(item)
    for (const item of that) if (!this.has(item)) result.add(item)
    return result
  })
  defineSetMethod('isSubsetOf', function isSubsetOf(other) {
    const that = asSet(other)
    for (const item of this) if (!that.has(item)) return false
    return true
  })
  defineSetMethod('isSupersetOf', function isSupersetOf(other) {
    const that = asSet(other)
    for (const item of that) if (!this.has(item)) return false
    return true
  })
  defineSetMethod('isDisjointFrom', function isDisjointFrom(other) {
    const that = asSet(other)
    for (const item of this) if (that.has(item)) return false
    return true
  })
}

// Node 20/22/24 standard helpers used by upstream 0.2.2-rc.3 packages/deps.
if (typeof process.getBuiltinModule !== 'function') {
  const { isBuiltin } = require('node:module')
  Object.defineProperty(process, 'getBuiltinModule', {
    configurable: true,
    writable: true,
    value: function getBuiltinModule(id) {
      const name = String(id)
      if (!isBuiltin(name)) return undefined
      try {
        return require(name)
      } catch {
        return undefined
      }
    },
  })
}

if (typeof URL === 'function' && typeof URL.parse !== 'function') {
  Object.defineProperty(URL, 'parse', {
    configurable: true,
    writable: true,
    value: function parse(input, base) {
      try {
        return arguments.length >= 2 && base !== undefined ? new URL(input, base) : new URL(input)
      } catch {
        return null
      }
    },
  })
}

if (typeof Error.isError !== 'function') {
  const { types } = require('node:util')
  Object.defineProperty(Error, 'isError', {
    configurable: true,
    writable: true,
    value: function isError(value) {
      return types.isNativeError(value)
    },
  })
}

if (typeof Promise.try !== 'function') {
  Object.defineProperty(Promise, 'try', {
    configurable: true,
    writable: true,
    value: function try_(fn) {
      const args = []
      for (let i = 1; i < arguments.length; i += 1) args.push(arguments[i])
      return new Promise(function (resolve) {
        resolve(fn.apply(undefined, args))
      })
    },
  })
}

if (typeof Object.groupBy !== 'function') {
  Object.defineProperty(Object, 'groupBy', {
    configurable: true,
    writable: true,
    value: function groupBy(items, keyFn) {
      const out = Object.create(null)
      let i = 0
      for (const item of items) {
        const rawKey = keyFn(item, i++)
        const key = typeof rawKey === 'symbol' ? rawKey : String(rawKey)
        if (!(key in out)) out[key] = []
        out[key].push(item)
      }
      return out
    },
  })
}

if (typeof Map.groupBy !== 'function') {
  Object.defineProperty(Map, 'groupBy', {
    configurable: true,
    writable: true,
    value: function groupBy(items, keyFn) {
      const out = new Map()
      let i = 0
      for (const item of items) {
        const key = keyFn(item, i++)
        const bucket = out.get(key)
        if (bucket === undefined) out.set(key, [item])
        else bucket.push(item)
      }
      return out
    },
  })
}

if (typeof Array.fromAsync !== 'function') {
  Object.defineProperty(Array, 'fromAsync', {
    configurable: true,
    writable: true,
    value: async function fromAsync(items, mapFn, thisArg) {
      const isAsync = items != null && typeof items[Symbol.asyncIterator] === 'function'
      const out = []
      let i = 0
      if (isAsync) {
        for await (const item of items) {
          out.push(mapFn ? await mapFn.call(thisArg, item, i++) : item)
        }
      } else {
        for (const item of items) {
          const awaited = await item
          out.push(mapFn ? await mapFn.call(thisArg, awaited, i++) : awaited)
        }
      }
      return out
    },
  })
}

if (typeof RegExp.escape !== 'function') {
  const SYNTAX_CHARS = /^[\^\$\\\.\*\+\?\(\)\[\]\{\}\|\/]$/
  const OTHER_PUNCT = /^[,\-=<>#&!%:;@~'`"]$/
  const CONTROL_ESCAPES = { '\t': '\\t', '\n': '\\n', '\v': '\\v', '\f': '\\f', '\r': '\\r' }
  Object.defineProperty(RegExp, 'escape', {
    configurable: true,
    writable: true,
    value: function escape(str) {
      if (typeof str !== 'string') throw new TypeError('Expected a string')
      let out = ''
      let first = true
      for (const ch of str) {
        if (first) {
          first = false
          if (/^[0-9A-Za-z]$/.test(ch)) {
            out += '\\x' + ch.charCodeAt(0).toString(16).padStart(2, '0')
            continue
          }
        }
        if (ch in CONTROL_ESCAPES) {
          out += CONTROL_ESCAPES[ch]
        } else if (SYNTAX_CHARS.test(ch) || OTHER_PUNCT.test(ch)) {
          out += '\\' + ch
        } else {
          const cp = ch.codePointAt(0)
          if (cp === 0x20 || cp <= 0x1F || (cp >= 0x7F && cp <= 0xA0) || cp === 0xFEFF || (cp >= 0x2000 && cp <= 0x200A) || cp === 0x2028 || cp === 0x2029 || cp === 0x202F || cp === 0x205F || cp === 0x3000 || (cp >= 0xD800 && cp <= 0xDFFF)) {
            out += cp <= 0xFF ? '\\x' + cp.toString(16).padStart(2, '0') : '\\u' + cp.toString(16).padStart(4, '0')
          } else {
            out += ch
          }
        }
      }
      return out
    },
  })
}

// Node 18.20.2 has the cascaded module loader (createModuleLoader), but its
// process-level instance is only reachable through the factory the runtime
// itself calls during startup — Node 22+ exposes getOrInitializeCascadedLoader
// for the same purpose. Wrapping the factory here (before the runtime boots)
// records that instance on globalThis so the dsh profile-resolution layer can
// patch it exactly the way it patches the Node 22/24 singleton.
try {
  const loaderModule = require('internal/modules/esm/loader')
  const createModuleLoader = loaderModule.createModuleLoader
  if (typeof createModuleLoader === 'function'
      && typeof loaderModule.getOrInitializeCascadedLoader !== 'function') {
    loaderModule.createModuleLoader = function patchedCreateModuleLoader(...args) {
      const instance = createModuleLoader.apply(this, args)
      const captured = globalThis.__capturedModuleLoaders ?? (globalThis.__capturedModuleLoaders = [])
      captured.push(instance)
      return instance
    }
  }
} catch {
  // --expose-internals absent; the loader stays unreachable and startup
  // will report that through the upstream validation error.
}
