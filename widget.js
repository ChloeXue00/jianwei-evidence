/* Drop-in element for a host on the same origin as this script. No account access. */
;(() => {
  const endpoint = new URL('verify.html', document.currentScript.src)
  if (customElements.get('jw-event-check')) return
  class EventCheck extends HTMLElement {
    connectedCallback() {
      if (this.frame) return
      if (location.origin !== endpoint.origin || location.origin === 'null') {
        this.textContent = '请将接入组件与核对页面部署到同一来源。'
        return
      }
      const frame = document.createElement('iframe')
      frame.title = '见微事件核对'
      frame.loading = 'lazy'
      frame.referrerPolicy = 'no-referrer'
      frame.style.cssText = 'display:block;width:100%;border:0;height:86px;color-scheme:light;'
      frame.src = endpoint.href
      this.frame = frame
      this.style.display = 'block'
      this.onMessage = ({ data, source, origin }) => {
        if (origin !== endpoint.origin || source !== frame.contentWindow || !data || data.version !== 1)
          return
        if (data.type === 'jw:ready') {
          this.ready = true
          this.sync()
        }
        if (data.type === 'jw:height' && Number.isFinite(data.px)) {
          frame.style.height = Math.min(760, Math.max(54, Math.ceil(data.px))) + 'px'
          if (!!data.chat !== !!this.chat) {
            this.chat = !!data.chat
            this.dispatchEvent(new CustomEvent('jw-dialogue', { detail: { open: this.chat } }))
            if (this.chat)
              requestAnimationFrame(() => {
                const rect = frame.getBoundingClientRect()
                if (rect.top < 0 || rect.bottom > window.innerHeight)
                  frame.scrollIntoView({ block: 'center' })
              })
          }
        }
        if (
          data.type === 'jw:subject' &&
          data.seq === this.seq &&
          typeof data.id === 'string' &&
          typeof data.at === 'string'
        )
          this.dispatchEvent(
            new CustomEvent('jw-subject', {
              detail: {
                id: data.id,
                at: data.at,
                focus: typeof data.focus === 'string' ? data.focus : '',
                followup: data.followup === true,
                anchor: typeof data.anchor === 'string' ? data.anchor : '',
                omit: data.omit === true,
              },
            }),
          )
        if (data.type === 'jw:matches' && data.seq === this.seq) {
          if (typeof data.anchor === 'string')
            this.dispatchEvent(new CustomEvent('jw-anchor', { detail: { anchor: data.anchor } }))
          this.dispatchEvent(new CustomEvent('jw-matches', { detail: data.result }))
        }
      }
      this.onFailure = () => {
        this.ready = false
        const msg = document.createElement('div')
        msg.setAttribute('role', 'alert')
        msg.textContent = '核对组件暂不可用。'
        const retry = document.createElement('button')
        retry.type = 'button'
        retry.textContent = '重新加载'
        retry.onclick = () => {
          msg.remove()
          frame.hidden = false
          frame.style.display = 'block'
          frame.src = endpoint.href
          this.watch()
        }
        msg.append(retry)
        frame.style.display = 'none'
        this.append(msg)
      }
      window.addEventListener('message', this.onMessage)
      frame.addEventListener('load', () => {
        if (!this.ready) this.watch()
      })
      this.replaceChildren(frame)
    }
    watch() {
      clearTimeout(this.timer)
      this.timer = setTimeout(() => {
        if (!this.ready) this.onFailure()
      }, 12000)
    }
    set context(value) {
      this.input = value
      this.seq = (this.seq || 0) + 1
      this.sync()
    }
    sync() {
      if (!this.ready || !this.frame) return
      clearTimeout(this.timer)
      const { surface, code, question, articleId, at, watchlist, preview } = this.input ?? {}
      try {
        this.frame.contentWindow.postMessage(
          {
            type: 'jw:context',
            version: 1,
            seq: this.seq,
            data: { surface, code, question, articleId, at, watchlist, preview },
            height: window.innerHeight,
          },
          endpoint.origin,
        )
      } catch {
        this.frame.contentWindow.postMessage(
          { type: 'jw:context', version: 1, seq: this.seq, data: null },
          endpoint.origin,
        )
      }
    }
    disconnectedCallback() {
      window.removeEventListener('message', this.onMessage)
      clearTimeout(this.timer)
      this.ready = false
      this.frame = null
    }
  }
  customElements.define('jw-event-check', EventCheck)
})()
