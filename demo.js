const clip = document.querySelector('video')
const chapters = Array.from(document.querySelectorAll('[data-t]'))
function mark() {
  const current = chapters.filter((b) => Number(b.dataset.t) <= clip.currentTime + 0.01).at(-1)
  for (const step of chapters) {
    if (step === current) step.setAttribute('aria-current', 'step')
    else step.removeAttribute('aria-current')
  }
}
for (const step of chapters)
  step.addEventListener('click', () => {
    clip.currentTime = Number(step.dataset.t)
    if (clip.getBoundingClientRect().top < 0) clip.scrollIntoView({ block: 'start' })
    clip.play().catch(() => {
      clip.controls = true
    })
    mark()
  })
clip.addEventListener('timeupdate', mark)
clip.addEventListener('seeked', mark)
