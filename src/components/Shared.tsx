import { useEffect, useId, useRef, type ReactNode } from 'react'
import {
  FileText,
  X,
  ArrowUpRight,
  ShieldCheck,
  CircleHelp,
  History,
  Database,
  CloudOff,
} from 'lucide-react'
import type { Evidence } from '../core/types'
import { sources } from '../core/engine'
import { portable, webHome } from '../core/edition'
import { citationLink } from '../core/data'

export function Dialog({
  children,
  title,
  onClose,
  size = '',
}: {
  children: ReactNode
  title: string
  onClose: () => void
  size?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const dialog = ref.current!
    const before = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      dialog.close()
      document.body.style.overflow = before
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={size}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) {
          const box = ref.current.getBoundingClientRect()
          if (
            e.clientX < box.left ||
            e.clientX > box.right ||
            e.clientY < box.top ||
            e.clientY > box.bottom
          )
            onClose()
        }
      }}
    >
      <div className="dialog-title">
        <h2 id={id}>{title}</h2>
        <button className="icon" aria-label="关闭" onClick={onClose}>
          <X />
        </button>
      </div>
      <div className="dialog-body">{children}</div>
    </dialog>
  )
}
export const originLink = citationLink
export function OutLink({
  item,
  quote,
  caption = '查看原文',
}: {
  item: Evidence
  quote?: string
  caption?: string
}) {
  const url = originLink(item, quote)
  if (!url) return <span className="quiet">未提供原文链接</span>
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="outlink" title={item.title}>
      {caption}
      <ArrowUpRight size={17} />
    </a>
  )
}
function keepTerms(text: string) {
  return text.split(/(机器人|传言|不属实|大额订单|公告编号|归母净利润)/g).map((v, i) =>
    i % 2 ? (
      <span className="term" key={i}>
        {v}
      </span>
    ) : (
      v
    ),
  )
}
export function Marked({ item }: { item: Evidence }) {
  const i = item.quote.indexOf(item.mark)
  if (i < 0) return <>{item.quote}</>
  return (
    <>
      {keepTerms(item.quote.slice(0, i))}
      <mark className={item.mark.length < 7 ? 'short-mark' : undefined}>{item.mark}</mark>
      {keepTerms(item.quote.slice(i + item.mark.length))}
    </>
  )
}
export function Grade({ item }: { item: Evidence }) {
  return (
    <span title={sources[item.grade].explain} className={'grade grade-' + item.grade}>
      {item.grade === 'U'
        ? item.checked
          ? '个人核对'
          : '待核线索'
        : item.grade + ' · ' + sources[item.grade].label}
    </span>
  )
}
export function Help({
  archive,
  integration = './integration.html',
}: {
  archive: Evidence[]
  integration?: string
}) {
  const n = archive.filter((r) => r.quarantined).length
  return (
    <div className="guide">
      {portable ? (
        <>
          <h3>离线核对</h3>
          <p>
            内置材料、轻量模型和报告导出可直接使用。查看外站原文需要网络，分享链接指向公开网页。新 PDF
            的文字提取和完整 BGE 模型见
            <a className="outlink" href={webHome} target="_blank" rel="noreferrer">
              网页版
            </a>
            。本机存储受浏览器设置影响，关闭前请导出记录。
          </p>
          <details>
            <summary>开源许可</summary>
            <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>
              {document.getElementById('license-text')?.textContent}
            </pre>
          </details>
        </>
      ) : (
        <p className="help-links">
          <a className="outlink" href={integration} target="_blank" rel="noreferrer">
            问财与资讯接入示例 <ArrowUpRight />
          </a>
          <a className="outlink" href="./demo.html" target="_blank" rel="noreferrer">
            观看 106 秒演示
          </a>
          <a className="outlink" href="./offline.html" download="见微-离线体验.html">
            下载单文件离线版
          </a>
        </p>
      )}
      <h3>
        <History /> 如何判断消息变了没有
      </h3>
      <p>
        点击播放或时间轴圆点，只看那个时点已披露的材料。点一条消息核对原话，点“查看依据”回到支撑结论的原件。试试在林州重机切换预告、修正和年报。
      </p>
      <h3>
        <ShieldCheck /> 先看证据，再看发布时间
      </h3>
      <p>
        等级表示来源对这条说法的证明能力，不代表概率。相同源头的转载只记一次。对于同一事项，明确更正取代旧版本。同级确认与否认并存且没有替代关系时标记冲突。
      </p>
      <dl className="rubric">
        {Object.entries(sources).map(([id, v]) => (
          <div key={id}>
            <dt>
              {id} · {v.label}
            </dt>
            <dd>{v.explain}</dd>
          </div>
        ))}
      </dl>
      <p>
        “事实”可指一份报告已发布，并不把预测内容当成已经实现的结果。“观点”是评价，“推测”依赖前提，“传闻”缺少原始确认。有效期按北京时间次日零点失效。到期本身不等于执行结果。
      </p>
      <h3>
        <FileText /> 四个时间各自代表什么
      </h3>
      <p>
        事件发生指行为或报告期，对外披露取页面标时或收录文件日期，抓取是本次读取材料的时间，更新是本条档案上次整理的时间。没有时分的披露按当天结束时纳入，不补造精确时刻。
      </p>
      <p>
        回放按披露时间重建，不还原当时网站的完整页面。来源不明的后补内容隔离处理。没有记录不代表没有发生。
      </p>
      <h3>
        <Database /> 历史材料的范围
      </h3>
      <p>
        内置 4 个公开案例，共 {archive.length} 份材料，其中 {n}{' '}
        份因版本时间不明单列。每条按来源日期标明范围。通过深交所、巨潮资讯、同花顺财经等公开页面核对，未接入实时行情或全市场推送。外站不可用时可以查阅已核对的摘录，不能据此推断最新情况。
      </p>
      <h3>
        <CircleHelp /> AI 能做什么
      </h3>
      <p>
        点输入框上方的问题，或直接贴一条消息。后续问题会跟在最新回答下面，点击出处可读对应原句。对话仅保留到页面刷新。左侧导入或加入本机自选后，按股票代码自动寻找已收录事件。星标单独关注事件，不读写同花顺账户。
      </p>
      <p>
        {' '}
        轻量模型随页面加载，在本机将字词组合映射到语义向量，再检查主体、事项、期间与措辞。
        {!portable && '可切换到 BGE 中文模型，首次需下载约 35 MB。下载或推理失败时会提示回退。'}
        信息太少时只用关键词和规则。相似度只用于检索。示例原句和证据等级预先整理，结论由公开规则重算。
      </p>
      <h3>
        <CloudOff /> 个人资料只保存在本机
      </h3>
      <p>
        关注、线索和个人核对保存在此浏览器中，可在“我的关注”管理。不要输入真实持仓、账号或密钥。切换设备或清除网站数据后无法恢复，请先导出。这里仅用于核对信息，不提供交易建议。
      </p>
    </div>
  )
}
