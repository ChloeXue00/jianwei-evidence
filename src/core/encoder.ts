import * as ort from 'onnxruntime-web/wasm'
export type Encoder = (text: string) => Promise<number[]>
export const MODEL_SHA = '15b717c382bcb518ba457b93ea6850ede7f4f1cd8937454aa06972366cd19bcc'
export const VOCAB_SHA = '45bbac6b341c319adc98a532532882e91a9cefc0329aa57bac9ae761c27b291c'

/** BERT BasicTokenizer + greedy WordPiece for simplified Chinese financial texts. */
export function tokenizer(vocab: string) {
  const index = new Map(
    vocab
      .trimEnd()
      .split(/\r?\n/)
      .map((s, i) => [s, i] as const),
  )
  if (index.get('[CLS]') !== 101 || index.get('[SEP]') !== 102 || index.get('[UNK]') !== 100)
    throw new Error('模型词表不匹配')
  return (text: string) => {
    const normalized = text
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/[\u0000\uFFFD\p{Cf}]/gu, '')
    const words =
      normalized.match(/[\p{Script=Han}\p{P}\p{S}]|[^\p{Script=Han}\s\p{P}\p{S}\p{C}]+/gu) ?? []
    const ids = [101]
    for (const token of words) {
      if (ids.length >= 191) break
      if (index.has(token)) {
        ids.push(index.get(token)!)
        continue
      }
      if (token.length > 100) {
        ids.push(100)
        continue
      }
      const pieces: number[] = []
      for (let p = 0; p < token.length;) {
        let end = token.length,
          hit: number | undefined
        while (end > p) {
          hit = index.get((p ? '##' : '') + token.slice(p, end))
          if (hit !== undefined) break
          end--
        }
        if (hit === undefined) {
          pieces.length = 0
          pieces.push(100)
          break
        }
        pieces.push(hit)
        p = end
      }
      ids.push(...pieces)
    }
    return [...ids.slice(0, 191), 102]
  }
}
export async function makeEncoder(
  model: Uint8Array,
  vocab: string,
  base?: string,
  wasm?: Uint8Array,
): Promise<Encoder> {
  const tokenize = tokenizer(vocab)
  ort.env.wasm.numThreads = 1
  ort.env.wasm.proxy = false
  if (base) ort.env.wasm.wasmPaths = base
  if (wasm) ort.env.wasm.wasmBinary = wasm
  const session = await ort.InferenceSession.create(model, {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  })
  return async (text: string) => {
    const ids = tokenize(text)
    const tensor = (v: number[]) =>
      new ort.Tensor('int64', BigInt64Array.from(v.map(BigInt)), [1, v.length])
    const inputs = {
      input_ids: tensor(ids),
      attention_mask: tensor(ids.map(() => 1)),
      token_type_ids: tensor(ids.map(() => 0)),
    }
    const out = await session.run(inputs)
    const v = Array.from((out.last_hidden_state.data as Float32Array).slice(0, 512))
    Object.values(out).forEach((t) => t.dispose())
    Object.values(inputs).forEach((t) => t.dispose())
    const norm = Math.hypot(...v)
    if (v.length !== 512 || !norm || !Number.isFinite(norm)) throw new Error('没有可用的文本表示')
    return v.map((x) => x / norm)
  }
}
