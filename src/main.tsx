import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { AlertCircle, RefreshCw } from 'lucide-react'
import './style.css'
import App from './App'
import type { Evidence } from './core/types'
import { fetchSet } from './core/data'
import './pages/navigation.css'
import './workspace.css'
declare const __CATALOG_SHA__: string
function Boot() {
  const [attempt, retry] = useState(0)
  const [data, set] = useState<Evidence[]>()
  const [error, warn] = useState('')
  useEffect(() => {
    const ctrl = new AbortController()
    let live = true
    const timeout = window.setTimeout(() => ctrl.abort(), 14000)
    fetchSet('./evidence.json', __CATALOG_SHA__, ctrl.signal)
      .then((r) => {
        if (live) set(r)
      })
      .catch((e) => {
        if (live)
          warn(
            e.message?.match(/[\u4e00-\u9fa5]/)
              ? e.message
              : '未收到有效的材料文件，请检查网络或站点版本。',
          )
      })
      .finally(() => clearTimeout(timeout))
    return () => {
      live = false
      ctrl.abort()
      clearTimeout(timeout)
    }
  }, [attempt])
  if (data) return <App archive={data} />
  return (
    <main className="boot">
      <div className="wordmark">
        <img src="./mark.svg" alt="" />
        见微
      </div>
      {error ? (
        <section role="alert">
          <AlertCircle />
          <h1>证据未能加载</h1>
          <p>{error}</p>
          <p>本次没有生成事件判断。个人记录仍保留在本机。</p>
          <button
            className="primary"
            onClick={() => {
              warn('')
              retry((n) => n + 1)
            }}
          >
            <RefreshCw />
            重新加载
          </button>
        </section>
      ) : (
        <div role="status">正在核对材料完整性…</div>
      )}
    </main>
  )
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Boot />
  </StrictMode>,
)
