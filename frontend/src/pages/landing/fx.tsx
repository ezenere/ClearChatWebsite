// Efeitos da landing: texto que "decifra", letreiro infinito e número que conta.
import { type CSSProperties, useEffect, useState } from 'react'
import { cx } from '../../components/ui'
import { prefersReducedMotion, useInView } from './hooks'

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=_-'

/**
 * Mostra `text`, mas sempre que ele muda (ou ao entrar na tela) os caracteres passam por
 * símbolos aleatórios antes de assentar — o efeito de "decifrar".
 */
export function Scramble({
  text,
  className,
  speed = 1,
  style
}: {
  text: string
  className?: string
  speed?: number
  style?: CSSProperties
}) {
  const [shown, setShown] = useState(text)
  const [ref, inView] = useInView<HTMLSpanElement>(true)
  useEffect(() => {
    if (!inView || prefersReducedMotion()) {
      queueMicrotask(() => setShown(text))
      return
    }
    let frame = 0
    let raf = 0
    const total = Math.min(28, 10 + text.length / 6) / speed
    const tick = () => {
      frame++
      const done = frame / total
      let s = ''
      for (let i = 0; i < text.length; i++) {
        const ch = text[i]
        if (ch === ' ' || ch === '\n' || i / text.length < done) s += ch
        else s += GLYPHS[(Math.random() * GLYPHS.length) | 0]
      }
      setShown(s)
      if (done < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [text, inView, speed])
  return (
    <span ref={ref} className={className} style={style}>
      {shown}
    </span>
  )
}

/** Faixa que rola sem fim (pausa no hover); o conteúdo é duplicado para emendar. */
export function Marquee({ items, className }: { items: string[]; className?: string }) {
  const row = (hidden: boolean) => (
    <ul className="marquee-row" aria-hidden={hidden || undefined}>
      {items.map((t) => (
        <li key={t} className="flex items-center gap-10">
          <span>{t}</span>
          <span aria-hidden className="size-1 rounded-full bg-accent/60" />
        </li>
      ))}
    </ul>
  )
  return (
    <div className={cx('marquee', className)}>
      {row(false)}
      {row(true)}
    </div>
  )
}

/** Número que conta até `to` quando aparece. */
export function CountUp({
  to,
  format = (n) => String(Math.round(n)),
  ms = 1400
}: {
  to: number
  format?: (n: number) => string
  ms?: number
}) {
  const [ref, inView] = useInView<HTMLSpanElement>(true)
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!inView) return
    if (prefersReducedMotion()) {
      queueMicrotask(() => setN(to))
      return
    }
    const t0 = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / ms)
      setN(to * (1 - Math.pow(1 - p, 3)))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [inView, to, ms])
  return <span ref={ref}>{format(n)}</span>
}
