package main

// browserShimWindows is injected through AddScriptToExecuteOnDocumentCreated
// (w.Init), so it runs before any page script on every document. It provides
// the standard Web APIs that Chromium 109 (the pinned WebView2 runtime for
// Windows 7) lacks but the served frontend code uses:
//
//	AbortSignal.any        Chromium 116+
//	Promise.withResolvers  Chromium 119+
//	Object.groupBy         Chromium 117+
//	Map.groupBy            Chromium 117+
//	Set composition methods Chromium 122+
//	Array.fromAsync        Chromium 121+
//	URL.parse              Chromium 126+
//	Promise.try            Chromium 128+
//	Response.prototype.bytes Chromium 129+
//	RegExp.escape          Chromium 136+
//	Error.isError          ES2025 (used by zod/sdk helpers)
//	Map/WeakMap.prototype.getOrInsert* ES2025/2026 (used by PDF.js)
//	Uint8Array.{fromBase64,toBase64,toHex} ES2025 (used by PDF.js)
//	ES2023 array/String change-of-copy methods Chromium 110+
//	  (toReversed/toSorted/toSpliced/with/isWellFormed/toWellFormed — the
//	  client bundles call toSorted inside joinProviderDirectory, whose
//	  failure leaves the workspace picker's overlay stuck on screen)
//
// Every shim installs only what the runtime lacks and follows the ES2024 /
// WHATWG specifications, so newer runtimes ignore it entirely. The served
// frontend never runs outside this shell on Windows 7, which is the only
// place this script is injected.
const browserShim = `(function () {
  'use strict'
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.any !== 'function') {
    AbortSignal.any = function any(signals) {
      const controller = new AbortController()
      const cleanups = []
      let done = false
      const onAbort = function () {
        if (done) return
        done = true
        for (let i = 0; i < cleanups.length; i++) cleanups[i]()
        const reason = this.reason
        controller.abort(reason)
      }
      if (signals && signals.length) {
        for (const signal of signals) {
          if (signal.aborted) {
            done = true
            for (let i = 0; i < cleanups.length; i++) cleanups[i]()
            controller.abort(signal.reason)
            return controller.signal
          }
          signal.addEventListener('abort', onAbort)
          cleanups.push(function () { signal.removeEventListener('abort', onAbort) })
        }
      }
      return controller.signal
    }
  }
  if (typeof Promise.withResolvers !== 'function') {
    Promise.withResolvers = function withResolvers() {
      const out = {}
      out.promise = new Promise(function (resolve, reject) {
        out.resolve = resolve
        out.reject = reject
      })
      return out
    }
  }
  if (typeof Object.groupBy !== 'function') {
    Object.groupBy = function groupBy(items, keyFn) {
      const out = Object.create(null)
      let i = 0
      for (const item of items) {
        const key = keyFn(item, i++)
        const text = String(key)
        if (!(text in out)) out[text] = []
        out[text].push(item)
      }
      return out
    }
  }
  if (typeof Map.groupBy !== 'function') {
    Map.groupBy = function groupBy(items, keyFn) {
      const out = new Map()
      let i = 0
      for (const item of items) {
        const key = keyFn(item, i++)
        const bucket = out.get(key)
        if (bucket === undefined) out.set(key, [item])
        else bucket.push(item)
      }
      return out
    }
  }
  if (typeof Set !== 'undefined' && typeof Set.prototype.union !== 'function') {
    const asSet = function (value) {
      if (value instanceof Set) return value
      return new Set(value)
    }
    const defineSetMethod = function (name, implementation) {
      Object.defineProperty(Set.prototype, name, { configurable: true, writable: true, value: implementation })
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
  if (typeof Array.fromAsync !== 'function') {
    Array.fromAsync = function fromAsync(items, mapFn, thisArg) {
      return new Promise(function (resolve, reject) {
        const out = []
        let i = 0
        const step = function () {
          let result
          try {
            result = items.next()
          } catch (error) { reject(error); return }
          if (result.done) { resolve(out); return }
          Promise.resolve(result.value).then(function (value) {
            return mapFn ? Promise.resolve(mapFn.call(thisArg, value, i++)) : value
          }).then(function (value) {
            out.push(value)
            step()
          }, reject)
        }
        try { step() } catch (error) { reject(error) }
      })
    }
  }
  if (typeof Array.prototype.toReversed !== 'function') {
    const defineArrayMethod = function (name, implementation) {
      Object.defineProperty(Array.prototype, name, { configurable: true, writable: true, value: implementation })
    }
    defineArrayMethod('toReversed', function toReversed() {
      return Array.from(this).reverse()
    })
    defineArrayMethod('toSorted', function toSorted(compareFn) {
      return Array.from(this).sort(compareFn)
    })
    defineArrayMethod('toSpliced', function toSpliced(start, deleteCount) {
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
    })
    defineArrayMethod('with', function withShim(index, value) {
      const length = this.length >>> 0
      let i = Number(index)
      if (Number.isNaN(i)) i = 0
      if (i < 0) i = length + i
      if (i < 0 || i >= length) throw new RangeError('Invalid index : ' + String(index))
      const out = Array.from(this)
      out[i] = value
      return out
    })
  }
  if (typeof String.prototype.isWellFormed !== 'function') {
    Object.defineProperty(String.prototype, 'isWellFormed', {
      configurable: true,
      writable: true,
      value: function isWellFormed() {
        const s = String(this)
        for (let i = 0; i < s.length; i += 1) {
          if ((s.charCodeAt(i) & 0xFC00) === 0xD800) {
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
  if (typeof URL === 'function' && typeof URL.parse !== 'function') {
    URL.parse = function parse(input, base) {
      try {
        return arguments.length >= 2 && base !== undefined ? new URL(input, base) : new URL(input)
      } catch {
        return null
      }
    }
  }
  if (typeof Promise.try !== 'function') {
    Promise.try = function tryShim(fn) {
      const args = []
      for (let i = 1; i < arguments.length; i += 1) args.push(arguments[i])
      return new Promise(function (resolve) {
        resolve(fn.apply(undefined, args))
      })
    }
  }
  if (typeof Error.isError !== 'function') {
    Error.isError = function isError(value) {
      return value instanceof Error || Object.prototype.toString.call(value) === '[object Error]'
    }
  }
  if (typeof RegExp.escape !== 'function') {
    const syntaxChars = /^[\^\$\\\.\*\+\?\(\)\[\]\{\}\|\/]$/
    const otherPunct = /^[,\-=<>#&!%:;@~'\x60"]$/
    const controlEscapes = { '\t': '\\t', '\n': '\\n', '\v': '\\v', '\f': '\\f', '\r': '\\r' }
    RegExp.escape = function escape(str) {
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
        if (ch in controlEscapes) {
          out += controlEscapes[ch]
        } else if (syntaxChars.test(ch) || otherPunct.test(ch)) {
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
    }
  }
  if (typeof Map !== 'undefined' && typeof Map.prototype.getOrInsert !== 'function') {
    Object.defineProperty(Map.prototype, 'getOrInsert', {
      configurable: true,
      writable: true,
      value: function getOrInsert(key, defaultValue) {
        if (this.has(key)) return this.get(key)
        this.set(key, defaultValue)
        return defaultValue
      },
    })
    Object.defineProperty(Map.prototype, 'getOrInsertComputed', {
      configurable: true,
      writable: true,
      value: function getOrInsertComputed(key, callbackfn) {
        if (this.has(key)) return this.get(key)
        const value = callbackfn(key)
        this.set(key, value)
        return value
      },
    })
  }
  if (typeof WeakMap !== 'undefined' && typeof WeakMap.prototype.getOrInsert !== 'function') {
    Object.defineProperty(WeakMap.prototype, 'getOrInsert', {
      configurable: true,
      writable: true,
      value: function getOrInsert(key, defaultValue) {
        if (this.has(key)) return this.get(key)
        this.set(key, defaultValue)
        return defaultValue
      },
    })
    Object.defineProperty(WeakMap.prototype, 'getOrInsertComputed', {
      configurable: true,
      writable: true,
      value: function getOrInsertComputed(key, callbackfn) {
        if (this.has(key)) return this.get(key)
        const value = callbackfn(key)
        this.set(key, value)
        return value
      },
    })
  }
  if (typeof Response !== 'undefined' && typeof Response.prototype.bytes !== 'function') {
    Object.defineProperty(Response.prototype, 'bytes', {
      configurable: true,
      writable: true,
      value: async function bytes() {
        return new Uint8Array(await this.arrayBuffer())
      },
    })
  }
  if (typeof Uint8Array !== 'undefined' && typeof Uint8Array.fromBase64 !== 'function') {
    Uint8Array.fromBase64 = function fromBase64(b64) {
      const bin = atob(String(b64).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/'))
      const out = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i)
      return out
    }
  }
  if (typeof Uint8Array !== 'undefined' && typeof Uint8Array.prototype.toBase64 !== 'function') {
    Object.defineProperty(Uint8Array.prototype, 'toBase64', {
      configurable: true,
      writable: true,
      value: function toBase64() {
        let bin = ''
        for (let i = 0; i < this.length; i += 0x8000) {
          bin += String.fromCharCode.apply(null, this.subarray(i, i + 0x8000))
        }
        return btoa(bin)
      },
    })
  }
  if (typeof Uint8Array !== 'undefined' && typeof Uint8Array.prototype.toHex !== 'function') {
    Object.defineProperty(Uint8Array.prototype, 'toHex', {
      configurable: true,
      writable: true,
      value: function toHex() {
        let out = ''
        for (let i = 0; i < this.length; i += 1) out += this[i].toString(16).padStart(2, '0')
        return out
      },
    })
  }
})()`
