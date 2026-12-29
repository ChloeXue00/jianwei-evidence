import type { Encoder } from './encoder.ts'
import { digest } from './data.ts'
let active: Promise<Encoder> | undefined
async function ready() {
  const { makeEncoder, MODEL_SHA, VOCAB_SHA } = await import('./encoder.ts')
  const root = new URL(import.meta.env.BASE_URL, document.baseURI)
  const get = async (name: string, hash: string) => {
    const r = await fetch(new URL('model/' + name, root), { signal: AbortSignal.timeout(35000) })
    if (!r.ok) throw new Error('模型下载失败 ' + r.status)
    const data = await r.arrayBuffer()
    if ((await digest(data)) !== hash) throw new Error('文件校验失败')
    return data
  }
  const [model, vocab] = await Promise.all([
    get('model_quantized.onnx', MODEL_SHA),
    get('vocab.txt', VOCAB_SHA),
  ])
  return makeEncoder(
    new Uint8Array(model),
    new TextDecoder().decode(vocab),
    new URL('runtime/', root).href,
  )
}
export function loadEncoder() {
  if (!active)
    active = ready().catch((e) => {
      active = undefined
      throw e
    })
  return active
}
