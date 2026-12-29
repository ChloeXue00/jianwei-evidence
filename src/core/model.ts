import type { Encoder } from './encoder.ts'
import { digest } from './data.ts'

let cached: Encoder | undefined
const RUNTIME_SHA = '71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4'
const total = 24010842 + 109540 + 11210254
/** Optional full model. The default compact model doesn't depend on these requests. */
export async function loadEncoder(signal: AbortSignal, progress: (percent: number) => void) {
  if (cached) return cached
  const { makeEncoder, MODEL_SHA, VOCAB_SHA } = await import('./encoder.ts')
  const root = new URL(import.meta.env.BASE_URL, document.baseURI)
  const group = new AbortController()
  const cancel = () => group.abort()
  signal.addEventListener('abort', cancel, { once: true })
  let loaded = 0
  let pct = 0
  // Stalled transfers and very slow connections should not block local analysis.
  const timer = setTimeout(cancel, 120000)
  const get = async (path: string, hash: string, size: number) => {
    const r = await fetch(new URL(path, root), { signal: group.signal })
    if (!r.ok || !r.body) throw Error('模型文件不可用')
    const reader = r.body.getReader()
    const data = new Uint8Array(size)
    let offset = 0
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (offset + value.byteLength > size) throw Error('模型文件大小不符')
      data.set(value, offset)
      offset += value.byteLength
      loaded += value.byteLength
      const p = Math.floor((100 * loaded) / total)
      if (pct !== p) {
        pct = p
        progress(p)
      }
    }
    if (offset !== size || (await digest(data)) !== hash) throw Error('模型文件校验失败')
    return data
  }
  try {
    signal.throwIfAborted()
    const [model, vocab, wasm] = await Promise.all([
      get('model/model_quantized.onnx', MODEL_SHA, 24010842),
      get('model/vocab.txt', VOCAB_SHA, 109540),
      get('runtime/ort-wasm-simd-threaded.wasm', RUNTIME_SHA, 11210254),
    ])
    signal.throwIfAborted()
    const encode = await makeEncoder(
      model,
      new TextDecoder().decode(vocab),
      new URL('runtime/', root).href,
      wasm,
    )
    cached = encode
    return encode
  } finally {
    clearTimeout(timer)
    group.abort()
    signal.removeEventListener('abort', cancel)
  }
}
