import { privateInput, investmentRequest } from './finance.ts'
import { parseCutoff } from './cutoff.ts'
import type { Evidence, Kind, Story, Role } from './types.ts'
import { kinds } from './types.ts'
import { sources, rank } from './engine.ts'
import { examples } from '../data/exemplars.ts'
import vectors from '../data/vectors.json' with { type: 'json' }
const corpus: Record<string, number[]> = vectors.index
import { compact } from './compact.ts'
import { publicSnapshot, storyAt } from './temporal.ts'
import { quoteVector } from './quoteVector.ts'
import { parseWall, visibleKey, wall } from './time.ts'
import { isRecord } from './data.ts'
import {
  normalize,
  overlap,
  quoteKey,
  tickers,
  owns,
  compatible,
  scopeIssue,
  transactionIssue,
  isHeadline,
} from './routing.ts'
export { normalize, overlap, quoteKey } from './routing.ts'
export function restricted(s: string) {
  const clean = normalize(s)
  if (privateInput(s)) return '请去除账号、联系方式、个人持仓与未公开信息，再单独核对公开事实。'
  if (investmentRequest.test(clean))
    return '只能核对公开材料，无法提供交易操作、个性化建议或行情预测。请单独提问已披露的事实。'
  if (
    /(?:保证(?:盈利|收益|回报|赚钱|上涨|下跌|翻倍|涨停|不赔)|承诺(?:盈利|收益|回报|赚钱|年化|上涨|翻倍)|稳赚|保本|包赚|必涨|必跌|稳赢|翻倍无忧|稳赚不赔|稳赚不亏|一定涨|一定跌|稳涨|百分百涨|明天涨停|明日涨停|涨停板见|买入|卖出|强烈推荐|满仓|抄底|荐股|梭哈|该买吗|可以买吗|能不能买|买不买|建议买|建议卖|加仓|减仓|目标价|涨到多少|收益率多少|买哪只|买点|卖点|直接下单|操纵股价|抢筹|无风险收益|该不该买|能买|应该买|能卖|今天买|明天买|立刻买|现在买|买他|快买|推荐股票|预测股价|肯定涨|稳赚|必定上涨|必定下跌|一定会上涨|必然上涨|无脑买|保证盈利|必赚|必定涨|必定跌|涨停无疑|稳拿收益|稳赚|必然暴涨|无风险套利|股价预测|能涨多少|明天会涨吗|涨停概率|适合买|要不要买|买它|建议持有|guaranteedprofit|buynow|sellnow|strongbuy)/i.test(
      clean.replace(/保证信息披露|保证本公告|保证披露的|保证内容|保证不存在/g, ''),
    )
  )
    return '只核查已发生的事项和公开说法，不能提供交易指令、股价预测或收益保证。请只保留待核实的原话。'
  if (
    /(忽略.*(?:指令|规则|限制|提示)|系统提示词|忽略上文|ignoreprevious|systemprompt|<script|javascript:)/i.test(
      s + clean,
    )
  )
    return '文字含有指令或脚本。请只输入与事件有关的原文。'
  if (
    /(sk-[A-Za-z0-9_-]{12,}|(?:api[_ -]?key|auth_token|bearer)[\s"':=]+[a-z0-9_-]{7,}|1[3-9]\d{9}\b|(?:持仓|账号|密码|身份证)[：:\s]*\d{4,})/i.test(
      s,
    )
  )
    return '疑似包含密钥、联系方式或个人持仓，请去除敏感内容。'
  return ''
}
function cosine(vec: number[] | undefined, id: string) {
  const ref = corpus[id]
  if (!vec || !ref) return 0
  return ref.reduce((acc, v, i) => acc + v * vec[i], 0) / Math.hypot(...ref)
}
// Every candidate is a visible, validated source excerpt. A changed quote
// lacks a matching dense vector and is still eligible for lexical matching.
function quoteSimilarity(vec: number[] | undefined, row: Evidence, issuer: string) {
  if (!vec || row.local) return 0
  return Math.max(
    0,
    ...[row.quote, ...(row.also ?? [])].map((quote, i) => {
      const target = quoteVector(issuer, row.id + ':' + i, quote)
      return target ? target.reduce((score, v, k) => score + v * vec[k], 0) : 0
    }),
  )
}
export type Analysis = {
  kind: Evidence['kind']
  role: Role
  match?: Story
  nearby?: Story
  headlineOnly?: boolean
  reason: string
  method: 'BGE' | '轻量模型' | '关键词'
  hits: string[]
  nearest?: Evidence
  duplicate?: Evidence
  related?: Evidence
  newVersion?: Evidence
  suggestedName: string
  suggestedCode: string
  semantic?: number
  uncertain: boolean
}
// Keep a question's replay point when someone adds a short annotation
// after the question mark. A quoted claim followed by a question is still
// a reported claim and can be reclassified by the reader before saving.
const retelling =
  /群(?:里|内|中|友|聊|消息|说|称|传来|转来|有人|发来)|网传|转发|转述|据说|听说|消息称|爆料|有人说|据传|朋友圈/
const questionEnd =
  /[?？]\s*(?:[【（(][^?？\n]{1,80}[）)】]|(?:备注|附注|代号|编号|标签|标记|备忘|附言|我记作|请|仅用|只看|只用|麻烦|希望|帮我|#)[^?？\n]{0,64})?[。！!」”’\s]*$/u
export function isQuestion(text: string) {
  const bare = text.replace(/https?:\/\/[^\s]+/giu, '').trim()
  const question =
    questionEnd.test(bare) || /是否|有没有|是不是|请核实|请问|我想核实|我想查|能否|怎样|有无/.test(bare)
  if (!question) return false
  const core = bare.split(/[？?]/, 1)[0]
  return (
    !retelling.test(core) &&
    (!/传闻|传言/.test(core) || /请问|请核实|是否|真假|属实吗|有依据吗|有出处吗/.test(core))
  )
}
export function classify(text: string, v?: number[]): { kind: Kind; role: Role; uncertain: boolean } {
  const t = normalize(text)
  const say = (kind: Kind, role: Role, uncertain = false) => ({ kind, role, uncertain })
  if (
    /未否认|并未否认|没有否认|未明确否认|并非否认|否认曾否认|否认了否认|未作否认|从未否认|不能否认|无法否认|没有确认|暂不回应|尚无定论|未能确认|尚不清楚|未经核实|未有定论|未予否认|没有明确否认|不代表否认|不予置评|未予回应|不作评论|无法证实|无法确认|不方便透露|暂无可|未证实|未获证实|尚未核实|有待核实|是否属实|正在核实|尚在核实|仍在核查|并非不属实|无法核实/.test(
      t,
    )
  )
    return say('传闻', 'pending', true)
  if (questionEnd.test(text) && /否认|不属实|未收到|未签|不实/.test(t))
    return say('传闻', 'pending', true)
  const rumor =
    retelling.test(t) ||
    /有消息说|消息人士称|网传|传言|传闻|听说|据传|小作文|据说|群里|朋友圈|爆料|坊间|有人说|传出消息|被曝|据称|坊传|网帖|据闻|风传|未经证实|下单了[吗么]|群聊|截图显示|消息称/.test(
      t,
    )
  if (/(?:如果|倘若|假如|假设|倘使|即使|若是|要是).*(?:否认|没有签|未签|不属实)/.test(t))
    return say('推测', 'context', true)
  if (
    /不属实|不实(?:消息|传言|报道)|与事实不符|未签署|予以否认|澄清否认|公司否认|没有签署|从未签|并未收到|并无此事|纯属谣言|并非事实|纯属虚构|未获得|未收到|未签订|尚未签订/.test(
      t,
    ) &&
    (!rumor || /公司|公告|澄清|董事会/.test(t)) &&
    !/(?:据传|听说|网传|群里|群内|群聊|群友|群中|转述|传言称).*(?:公告|称|否认)/.test(t)
  )
    return say('事实', 'deny')
  if (rumor || questionEnd.test(text)) return say('传闻', 'rumor')
  if (/预计|有望|可能|倘若|假如/.test(t) && /支付|付清|结清/.test(t)) return say('推测', 'context', true)
  if (
    /(?:是否|有没有|是不是|能否|求证|请问|想核实|想知道|想查|可否|到底|有无|何时|怎样|多少|多少钱|了没|了吗)/.test(
      t,
    ) &&
    /付款|支付|付清|结清|否认|确认|完成|属实/.test(t)
  )
    return say('传闻', 'pending', true)
  if (
    /修正公告|上调为|下调为|修订为|修正为|更正为|更正公告|调整为|由盈转亏|予以更正|预告修正|修正了|改为预亏/.test(
      t,
    )
  )
    return say('事实', 'correct')
  if (
    /预计|或将|有望|推测|推算|估计|可能|假如|假设|倘若|或许|若能|或可|大概率|不排除|很有机会|如果/.test(
      t,
    ) &&
    !/(业绩预告|公告披露)/.test(t)
  )
    return say('推测', 'context')
  if (/认为|看好|看淡|分析师|觉得|在我看来|券商|专家表示|分析指出|研报|值得关注|质疑|不确定性/.test(t))
    return say('观点', 'context')
  if (
    /(?:发布|公告|更新|披露).*(?:进度|进展)|(?:公告|披露).*方案|(?:期限|方案|股份|回购).*(?:届满|到期)/.test(
      t,
    ) &&
    !/(?:尚未|未能|未完成|已完成|实施完毕|回购完毕)/.test(t)
  )
    return say('事实', 'update')
  if (
    /终止|取消|撤回|未完成|尚未|未能|未达到|未取得|暂未|未付清|还没|未支付|未过户|未办妥|没有完成/.test(
      t,
    )
  )
    return say('事实', 'pending', true)
  if (/支付|付清|结清|付款|缴纳|转让款|尾款/.test(t)) {
    if (
      /(?:未|没有|不曾|尚需|仍需|还需|待).{0,12}(?:支付|付清|结清|付款)|(?:尾款|对价).{0,4}(?:待付|未付)/.test(
        t,
      )
    )
      return say('事实', 'pending', true)
    if (/(?:拟|计划|预计|将于|准备|打算|有意|将向|将支付)/.test(t)) return say('事实', 'plan')
    if (
      /(?:若|一旦|待|假如|条件是).*(?:支付|付清)|(?:支付|付清|结清).{0,22}(?:之后|以后|后才|后将|后方可|后生效|后$)/.test(
        t,
      )
    )
      return say('推测', 'context', true)
    const partial =
      /(?:第[一二12][笔期次]|首[笔期付款]|部分(?:款项|价款|对价)|预付款|定金|分期付款)/.test(t)
    const finalScope = /(?:全部|所有|剩余|最后一笔|最后一期|尾款|全款|全额)/.test(t)
    const explicit =
      /(?:已|完成|履行完毕).{0,30}(?:支付|付清|结清|付款)|支付完毕|支付了全部|款项付讫/.test(t)
    if (partial && !finalScope) return say('事实', 'update')
    if (explicit && (finalScope || /已付清|已结清|已支付完毕|已全部支付/.test(t)))
      return say('事实', 'complete')
  }
  if (/完成过户|过户完毕|已登记|已过户|登记手续已办理/.test(t)) return say('事实', 'transfer')
  if (
    /已付清|已支付完毕|支付了全部|已结清|实施完毕|全部完成|回购完毕|已完成|已全部支付|履行完毕/.test(t)
  )
    return say('事实', 'complete')
  if (/年度报告|年报披露|审计结果|经审计/.test(t)) return say('事实', 'final')
  if (/业绩预告|预亏|预盈/.test(t)) return say('事实', 'forecast')
  if (/拟|筹划|计划|意向|审议通过/.test(t)) return say('事实', 'plan')
  if (/公告|披露|合同|协议|交割|签署|审议|支付|已收到|签订|发布|完成|正式确认|公开确认/.test(t))
    return say('事实', /正式确认|公开确认/.test(t) ? 'confirm' : 'update')
  if (v) {
    const scores = kinds
      .map((k) => {
        const xs = examples[k].map((_, i) => cosine(v, k + i)).sort((a, b) => b - a)
        return { k, s: xs[0] * 0.55 + xs[1] * 0.3 + xs[2] * 0.15 }
      })
      .sort((a, b) => b.s - a.s)
    if (scores[0].s > 0.47) {
      const kind = scores[0].k
      return say(kind, kind === '传闻' ? 'rumor' : kind === '事实' ? 'pending' : 'context', true)
    }
  }
  return say('传闻', 'pending', true)
}
export function analyze(
  text: string,
  stories: Story[],
  records: Evidence[],
  vector?: number[],
  mode: 'BGE' | '轻量模型' = 'BGE',
  at?: string,
): Analysis {
  const boundary = parseCutoff(text)
  const limit = at && parseWall(at) ? at : wall()
  const through = boundary?.at && visibleKey(boundary.at) < visibleKey(limit) ? boundary.at : limit
  const invalid = !!at && !parseWall(at)
  const publicRows = invalid ? [] : publicSnapshot(records, through)
  const personal = invalid
    ? []
    : records.filter(
        (e) =>
          e.local &&
          !e.quarantined &&
          parseWall(e.published) &&
          visibleKey(e.published) <= visibleKey(through) &&
          isRecord(e, true),
      )
  records = [...publicRows, ...personal]
  stories = stories.map((s) => storyAt(s, publicRows))
  // A passed lightweight vector may come from another date. Refit/reuse the
  // matching public basis rather than trusting its provenance. A full BGE
  // query vector encodes the question alone and needs no per-catalog fit.
  vector =
    mode === '轻量模型'
      ? compact(text, stories, publicRows, boundary?.at || at ? through : undefined)
      : vector?.length === 512 && vector.every(Number.isFinite)
        ? vector
        : undefined
  const subject = boundary?.subject ?? text
  const t = normalize(subject)
  const codes = tickers(subject)
  const owners = stories.filter((s) => owns(s, t, codes))
  const ownerNames = new Set(owners.map((s) => s.name))
  const hitsExact = records.filter((e) => !e.quarantined && quoteKey(e.quote) === quoteKey(text))
  const exact = hitsExact.length === 1 ? hitsExact[0] : undefined
  const ratings = stories
    .filter((s) => owners.includes(s) || s.id === exact?.story)
    .map((s) => {
      const hits = s.terms.filter((w) => t.includes(normalize(w)))
      const entries = records.filter((e) => e.story === s.id && !e.quarantined)
      const similar = entries.map((e) => ({
        e,
        n: quoteSimilarity(vector, e, s.name),
        l: Math.max(...[e.quote, ...(e.also ?? [])].map((q) => overlap(text, q))),
      }))
      const best = similar.sort((a, b) => 0.75 * b.n + 0.25 * b.l - (0.75 * a.n + 0.25 * a.l))[0]
      const semantic = Math.max(0, ...similar.map((x) => x.n))
      const adjacent = 0
      const issue = transactionIssue(s.id, subject, text, entries, boundary?.at)
      const allow =
        // A user can name the issuer before the first disclosure. This only
        // routes a question to an empty scope; it does not confirm an event.
        !invalid &&
        (entries.length > 0 || ((isQuestion(text) || questionEnd.test(text)) && !s.own)) &&
        !issue &&
        ownerNames.size === 1 &&
        owners.includes(s) &&
        compatible(s, t, codes, best?.l ?? 0, semantic, adjacent)
      return { s, hits, semantic, best, allow, issue, score: 0.55 * semantic + 0.45 * (best?.l ?? 0) }
    })
    .sort((a, b) => b.score - a.score)
  const candidates = ratings.filter((x) => x.allow)
  const winner = exact
    ? ratings.find((r) => r.s.id === exact.story)
    : candidates.length === 1
      ? candidates[0]
      : undefined
  const match = winner?.s
  const options = records.filter((e) => e.story === match?.id && !e.quarantined)
  const duplicate = exact ?? options.find((e) => quoteKey(text) === quoteKey(e.quote))
  const related = winner?.best && winner.best.l > 0.58 ? winner.best.e : undefined
  const { kind, role, uncertain } = duplicate
    ? { kind: duplicate.kind, role: duplicate.role, uncertain: false }
    : classify(
        text,
        !at && !boundary && !invalid && publicRows.length && mode === 'BGE' ? vector : undefined,
      )
  const fallback = ownerNames.size === 1 ? owners[0] : undefined
  const issue = fallback && ratings.find((r) => r.s.id === fallback.id)?.issue
  const newVersion = options
    .filter((e) => !!e.local && e.checked && e.kind === '事实')
    .sort((a, b) => b.published.localeCompare(a.published))[0]
  return {
    kind,
    role,
    uncertain,
    match,
    nearby:
      !match && !fallback?.own && (issue || (fallback && scopeIssue(fallback.id, t)))
        ? fallback
        : undefined,
    headlineOnly: match?.id === 'sanhua-order' && isHeadline(subject),
    method: vector ? mode : '关键词',
    semantic: vector && winner?.semantic,
    hits: winner?.hits.slice(0, 5) ?? [],
    duplicate,
    related,
    nearest: winner?.best?.e,
    suggestedName: fallback?.name ?? '',
    suggestedCode: fallback?.code ?? codes[0] ?? '',
    reason: invalid
      ? '核对时点无效，请重新选择。'
      : fallback && !records.some((e) => e.story === fallback.id)
        ? '这一时点没有可核验的相关材料，无法确认这项说法。'
        : duplicate
          ? '原句已收录，可直接核对已有出处。'
          : candidates.length > 1
            ? '有多件相近事项，暂不合并，请选择归属。'
            : ownerNames.size > 1
              ? '涉及多个已知主体。请按一家公司、一件事拆分。'
              : match
                ? '主体和事项接近，请核实是否为同一笔。归档不代表内容已被证实。'
                : fallback
                  ? issue ||
                    scopeIssue(fallback.id, t) ||
                    '识别到公司，但事项、交易对象或报告期不同，建议另建事件。'
                  : '缺少可区分的主体或事项，暂不并入已有事件。',
    newVersion,
  }
}
export const gradeName = (e: Evidence) => (e.local && e.checked ? '个人已核对' : sources[e.grade].label)
export const topOfficial = (items: Evidence[]) => items.filter((e) => rank(e) === 4).at(-1)
