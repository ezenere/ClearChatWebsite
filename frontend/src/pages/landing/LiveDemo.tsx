// O app ao vivo: uma réplica em HTML do chat do ClearChat (mesmo desenho do app — balão do usuário,
// resposta sem balão, passos sem caixa e o trilho do agente), rodando um roteiro quando aparece na
// tela. Cada passo abre (argumentos e resultado), a aprovação espera você (ou se resolve sozinha) e
// as faixas entre chamadas mostram modelo, tokens, cache, custo e tempo. Segue o tema do sistema.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowUp,
  Brain,
  FilePen,
  FileText,
  Loader2,
  Mic,
  PanelRight,
  Plus,
  RotateCcw,
  Settings,
  ShieldAlert,
  Square,
  SquarePen,
  Terminal
} from 'lucide-react'
import { cx } from '../../components/ui'
import { useInView } from './hooks'

type Tone = 'run' | 'ok' | 'error' | 'ask'
type Item =
  | { id: string; kind: 'user'; text: string; time: string }
  | { id: string; kind: 'reason'; running: boolean; secs: number; text: string }
  | { id: string; kind: 'text'; body: ReactNode; lead: boolean }
  | {
      id: string
      kind: 'tool'
      icon: 'shell' | 'read' | 'edit'
      name: string
      summary: string
      tone: Tone
      out: string
    }
  | { id: string; kind: 'gap'; info: string; time: string; foot?: boolean }

const ICON = { shell: Terminal, read: FileText, edit: FilePen }

const CHATS = [
  { title: 'Corrigir o teste do retry', when: 'agora' },
  { title: 'Roteiro de 3 dias em Lisboa', when: '2 h' },
  { title: 'Resumo do artigo sobre CRDTs', when: 'ontem' },
  { title: 'Script de backup com rsync', when: '3 d' },
  { title: 'Ideias de nomes para o app', when: '6 d' }
]

function Code({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-[4px] bg-hover px-[0.35em] py-[0.1em] font-mono text-[0.86em]">
      {children}
    </code>
  )
}

/** Anéis da cota da assinatura (fora: sessão; dentro: semana). */
export function QuotaRings({
  session,
  week,
  className
}: {
  session: number
  week: number
  className?: string
}) {
  const ring = (r: number, pct: number, cls: string) => {
    const c = 2 * Math.PI * r
    return (
      <>
        <circle cx="9" cy="9" r={r} fill="none" strokeWidth="2" className="stroke-active" />
        <circle
          cx="9"
          cy="9"
          r={r}
          fill="none"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={`${(c * pct) / 100} ${c}`}
          transform="rotate(-90 9 9)"
          className={cls}
        />
      </>
    )
  }
  return (
    <svg
      viewBox="0 0 18 18"
      className={cx('size-[18px]', className)}
      role="img"
      aria-label={`Cota da assinatura: sessão ${session}%, semana ${week}%`}
    >
      {ring(7.5, session, 'stroke-accent-strong')}
      {ring(4, week, 'stroke-subtle')}
    </svg>
  )
}

type Ctl = { signal: AbortSignal }
const sleep = (ms: number, ctl: Ctl) =>
  new Promise<void>((res, rej) => {
    const t = setTimeout(res, ms)
    ctl.signal.addEventListener('abort', () => {
      clearTimeout(t)
      rej(new DOMException('aborted', 'AbortError'))
    })
  })

export function LiveDemo() {
  const [ref, inView] = useInView<HTMLDivElement>()
  const [items, setItems] = useState<Item[]>([])
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [run, setRun] = useState(0)
  const [go, setGo] = useState(false)
  const decision = useRef<((ok: boolean) => void) | null>(null)
  const scroller = useRef<HTMLDivElement>(null)

  const add = (it: Item) => setItems((l) => [...l, it])
  const patch = (id: string, p: Partial<Item>) =>
    setItems((l) => l.map((x) => (x.id === id ? ({ ...x, ...p } as Item) : x)))

  // começa na primeira vez que aparece; sair da tela não reinicia
  if (inView && !go) setGo(true)

  const restart = () => {
    setItems([])
    setOpen({})
    setDone(false)
    setBusy(false)
    setAsking(false)
    setRun((n) => n + 1)
  }

  useEffect(() => {
    if (!go) return
    const ac = new AbortController()
    const ctl = { signal: ac.signal }
    const wait = (ms: number) => sleep(ms, ctl)
    const script = async () => {
      await wait(500)
      add({
        id: 'u',
        kind: 'user',
        text: 'O teste do retry voltou a falhar. Descobre o porquê e corrige?',
        time: '14:02'
      })
      setBusy(true)
      await wait(650)
      add({
        id: 'r1',
        kind: 'reason',
        running: true,
        secs: 2,
        text: 'Primeiro reproduzo a falha e leio o código do retry; só depois mexo em algo.'
      })
      await wait(1500)
      patch('r1', { running: false })
      add({
        id: 't1',
        kind: 'text',
        lead: false,
        body: 'Vou rodar o teste e ler o código do retry.'
      })
      await wait(550)
      add({
        id: 'a1',
        kind: 'tool',
        icon: 'shell',
        name: 'Terminal',
        summary: 'npm test -- retry',
        tone: 'run',
        out: '✗ retry respeita o atraso\n  esperado 500 ms, recebeu 0 ms\n\n12 passed, 1 failed'
      })
      await wait(260)
      add({
        id: 'a2',
        kind: 'tool',
        icon: 'read',
        name: 'Ler arquivo',
        summary: 'src/agent/retry.ts',
        tone: 'run',
        out: 'const delay = config.retryDelay // lido aqui…\nawait loadConfig()             // …e carregado só aqui'
      })
      await wait(700)
      patch('a2', { tone: 'ok' })
      await wait(800)
      patch('a1', { tone: 'ok' })
      await wait(250)
      add({
        id: 'g1',
        kind: 'gap',
        info: 'Claude Opus 5.5 · 18,2 mil tokens · 94% do cache · US$ 0,006 · 4,1 s',
        time: '14:02'
      })
      await wait(650)
      add({
        id: 'r2',
        kind: 'reason',
        running: true,
        secs: 1,
        text: 'O retryDelay é lido antes de a config carregar. Basta inverter as duas linhas.'
      })
      await wait(1100)
      patch('r2', { running: false })
      add({
        id: 'b1',
        kind: 'tool',
        icon: 'edit',
        name: 'Editar arquivo',
        summary: 'src/agent/retry.ts',
        tone: 'ask',
        out: '- const delay = config.retryDelay\n  await loadConfig()\n+ const delay = config.retryDelay'
      })
      setAsking(true)
      const ok = await new Promise<boolean>((res, rej) => {
        decision.current = res
        const t = setTimeout(() => res(true), 5200)
        ac.signal.addEventListener('abort', () => {
          clearTimeout(t)
          rej(new DOMException('aborted', 'AbortError'))
        })
      })
      decision.current = null
      setAsking(false)
      patch('b1', { tone: ok ? 'ok' : 'error' })
      if (ok) {
        await wait(450)
        add({
          id: 'b2',
          kind: 'tool',
          icon: 'shell',
          name: 'Terminal',
          summary: 'npm test -- retry',
          tone: 'run',
          out: '✓ retry respeita o atraso\n\n13 passed'
        })
        await wait(1300)
        patch('b2', { tone: 'ok' })
      }
      await wait(250)
      add({
        id: 'g2',
        kind: 'gap',
        info: `Claude Opus 5.5 · 19 mil tokens · 96% do cache · US$ 0,004 · ${ok ? '3,6' : '1,2'} s`,
        time: '14:03'
      })
      await wait(700)
      add({
        id: 'f',
        kind: 'text',
        lead: true,
        body: ok ? (
          <>
            Corrigido. O <Code>retryDelay</Code> era lido antes do <Code>loadConfig()</Code> — agora
            a config carrega primeiro.{' '}
            <strong className="font-semibold">13 testes passando.</strong>
          </>
        ) : (
          <>
            Tudo bem, não mexi no arquivo. A causa é o <Code>retryDelay</Code> lido antes do{' '}
            <Code>loadConfig()</Code>; quer que eu proponha outra correção?
          </>
        )
      })
      add({
        id: 'ff',
        kind: 'gap',
        foot: true,
        info: 'Claude Opus 5.5 · 19,4 mil tokens · 97% do cache · US$ 0,002 · 1,8 s',
        time: '14:03'
      })
      setBusy(false)
      setDone(true)
    }
    script().catch((e) => {
      if ((e as Error).name !== 'AbortError') throw e
    })
    return () => ac.abort()
  }, [go, run])

  // a conversa acompanha o fim (rola só a caixa, nunca a página)
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [items, open])

  const decide = useCallback((ok: boolean) => decision.current?.(ok), [])

  // trilho: da 1ª à última bolinha visível; a linha só desce quando há algo abaixo
  const dots = items
    .map((it, i) => ({ it, i }))
    .filter(
      ({ it }) =>
        it.kind === 'reason' || it.kind === 'tool' || (it.kind === 'text' && it.lead === true)
    )
    .map(({ i }) => i)
  const first = dots[0] ?? -1
  const last = dots[dots.length - 1] ?? -1
  const lineAt = (i: number) => ({
    up: first >= 0 && i > first && i <= last,
    down: i >= first && i < last
  })

  return (
    <div
      ref={ref}
      className="lp-window lp-edge overflow-hidden rounded-[18px] p-1.5"
      aria-label="Demonstração: o agente do ClearChat investigando e corrigindo um teste"
      role="region"
    >
      <div className="flex h-[560px] overflow-hidden rounded-[13px] bg-frame sm:h-[600px]">
        {/* barra lateral (na moldura) */}
        <aside className="hidden w-[210px] shrink-0 flex-col md:flex" aria-hidden>
          <div className="flex h-10 items-center gap-1.5 px-3.5">
            <span className="size-2.5 rounded-full bg-active" />
            <span className="size-2.5 rounded-full bg-active" />
            <span className="size-2.5 rounded-full bg-active" />
          </div>
          <div className="px-2.5">
            <span className="flex h-8 items-center gap-2 rounded-full bg-surface px-3 text-[13px] text-fg">
              <SquarePen className="size-3.5 text-subtle" /> Novo chat
            </span>
          </div>
          <p className="mt-4 mb-1 px-4 text-[12.5px] text-subtle">Chats</p>
          <div className="space-y-px px-2">
            {CHATS.map((c, i) => (
              <div
                key={c.title}
                className={cx(
                  'flex h-8 items-center gap-2 rounded-lg px-2.5 text-[13px]',
                  i === 0 ? 'bg-surface text-fg' : 'text-muted'
                )}
              >
                <span className="min-w-0 flex-1 truncate">{c.title}</span>
                <span className="shrink-0 text-[11px] text-faint">{c.when}</span>
              </div>
            ))}
          </div>
          <div className="mt-auto flex items-center gap-2 px-4 pb-3 text-[13px] text-muted">
            <Settings className="size-3.5 text-subtle" /> Configurações
          </div>
        </aside>

        {/* folha */}
        <div className="my-0 mr-0 flex min-w-0 flex-1 flex-col rounded-none bg-bg md:my-1.5 md:mr-1.5 md:rounded-[11px] md:ring-1 md:ring-border">
          <div className="flex h-10 shrink-0 items-center gap-2 px-4">
            <span className="min-w-0 truncate text-[13px] font-medium">
              Corrigir o teste do retry
            </span>
            <span className="hidden h-5 items-center rounded-full bg-hover px-2 text-[11px] text-muted sm:inline-flex">
              Claude Code
            </span>
            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                onClick={restart}
                className={cx(
                  'press flex h-7 items-center gap-1.5 rounded-lg px-2 text-[12px] text-subtle hover:bg-hover hover:text-fg',
                  !done && 'pointer-events-none opacity-0'
                )}
                tabIndex={done ? 0 : -1}
                aria-hidden={!done}
              >
                <RotateCcw className="size-3.5" /> Ver de novo
              </button>
              <span className="flex size-7 items-center justify-center text-subtle" aria-hidden>
                <PanelRight className="size-4" />
              </span>
            </div>
          </div>

          <div
            ref={scroller}
            className="ld-scroll min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-4 sm:px-8"
          >
            <div className="mx-auto max-w-[640px] pl-1.5 text-[13.5px] leading-[1.6] sm:pl-3">
              {items.map((it, i) => {
                const { up, down } = lineAt(i)
                const lines = (
                  <>
                    {up && <span className="ld-line ld-line-up" />}
                    {down && <span className="ld-line ld-line-down" />}
                  </>
                )
                if (it.kind === 'user')
                  return (
                    <div key={it.id} className="ld-in mb-3 flex flex-col items-end">
                      <div className="max-w-[85%] rounded-bubble bg-bubble px-3 py-2 text-on-bubble">
                        {it.text}
                      </div>
                      <span className="mt-1 mr-1 text-[11px] text-faint">{it.time}</span>
                    </div>
                  )
                if (it.kind === 'reason')
                  return (
                    <div key={it.id} className="ld-ri ld-in">
                      {lines}
                      <span className="ld-dot" />
                      <button
                        type="button"
                        onClick={() => setOpen((o) => ({ ...o, [it.id]: !o[it.id] }))}
                        className="-ml-2 flex h-7 items-center gap-2 rounded-lg px-2 text-[13px] text-subtle hover:bg-hover hover:text-fg"
                        aria-expanded={!!open[it.id]}
                      >
                        <Brain className="size-3.5" />
                        {it.running ? (
                          <span className="animate-pulse-soft">Pensando…</span>
                        ) : (
                          `Raciocínio · ${it.secs} s`
                        )}
                      </button>
                      {open[it.id] && (
                        <p className="ld-in pb-1 text-[13px] text-subtle">{it.text}</p>
                      )}
                    </div>
                  )
                if (it.kind === 'text')
                  return (
                    <div key={it.id} className="ld-ri ld-in py-1">
                      {lines}
                      {it.lead && <span className="ld-dot" data-hollow="" />}
                      <p className="text-fg">{it.body}</p>
                    </div>
                  )
                if (it.kind === 'tool') {
                  const Icon = ICON[it.icon]
                  const isOpen = !!open[it.id]
                  return (
                    <div key={it.id} className="ld-ri ld-in">
                      {lines}
                      <span className="ld-dot" data-tone={it.tone} />
                      <button
                        type="button"
                        onClick={() => setOpen((o) => ({ ...o, [it.id]: !o[it.id] }))}
                        aria-expanded={isOpen}
                        className="-ml-2 flex h-7 w-[calc(100%+8px)] items-center gap-2 rounded-lg px-2 text-left hover:bg-hover"
                      >
                        <Icon className="size-3.5 shrink-0 text-subtle" />
                        <span className="shrink-0 text-[13px] font-medium text-fg">{it.name}</span>
                        <span className="min-w-0 truncate font-mono text-[12px] text-subtle">
                          {it.summary}
                        </span>
                        <span className="ml-auto flex shrink-0 items-center gap-1.5 pl-2 text-[11.5px]">
                          {it.tone === 'run' && (
                            <span className="flex items-center gap-1 text-subtle">
                              <Loader2 className="size-3 animate-spin" /> executando
                            </span>
                          )}
                          {it.tone === 'ask' && (
                            <span className="text-warning">aguardando aprovação</span>
                          )}
                          {it.tone === 'error' && <span className="text-danger">negada</span>}
                        </span>
                      </button>
                      {(isOpen || it.tone === 'ask') && (
                        <pre
                          className={cx(
                            'ld-in my-1 overflow-x-auto rounded-lg px-3 py-2 font-mono text-[11.5px] leading-[1.6] whitespace-pre',
                            it.tone === 'ask' ? 'bg-hover' : 'bg-control text-muted'
                          )}
                        >
                          {it.out.split('\n').map((l, k) => (
                            <span
                              key={k}
                              className={cx(
                                'block',
                                l.startsWith('+') && 'text-success',
                                l.startsWith('-') && 'text-danger',
                                l.startsWith('✗') && 'text-danger',
                                l.startsWith('✓') && 'text-success'
                              )}
                            >
                              {l || ' '}
                            </span>
                          ))}
                        </pre>
                      )}
                      {it.tone === 'ask' && asking && (
                        <div className="ld-in mt-1 mb-2 rounded-xl bg-warning/[0.08] p-2.5 ring-1 ring-warning/30">
                          <p className="flex items-center gap-1.5 text-[12.5px] text-fg">
                            <ShieldAlert className="size-3.5 text-warning" />
                            Editar <span className="font-mono text-[12px]">src/agent/retry.ts</span>
                            ?
                          </p>
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => decide(true)}
                              className="press h-7 rounded-lg bg-accent px-3 text-[12.5px] font-medium text-on-accent hover:bg-accent-hover"
                            >
                              Sim
                            </button>
                            <button
                              type="button"
                              onClick={() => decide(true)}
                              className="press h-7 rounded-lg bg-hover px-3 text-[12.5px] font-medium text-fg hover:bg-active"
                            >
                              Sim + whitelist
                            </button>
                            <button
                              type="button"
                              onClick={() => decide(false)}
                              className="press h-7 rounded-lg bg-hover px-3 text-[12.5px] font-medium text-fg hover:bg-active"
                            >
                              Não
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                }
                // faixa entre chamadas (ou rodapé da última): informações + hora sempre
                return (
                  <div
                    key={it.id}
                    className={cx('ld-in group/gap', it.foot ? 'py-1 pl-7' : 'ld-gap')}
                    data-dashed={!it.foot && (up || down) ? '' : undefined}
                  >
                    <div className="flex items-center gap-3 text-[11.5px] text-faint">
                      <span className="min-w-0 truncate opacity-0 transition-opacity duration-200 group-hover/gap:opacity-100 [@media(hover:none)]:opacity-100">
                        {it.info}
                      </span>
                      <span className="ml-auto shrink-0 tabular-nums">{it.time}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* composer */}
          <div className="shrink-0 px-3 pb-3 sm:px-6">
            <div className="mx-auto max-w-[680px] rounded-card border border-border-strong bg-surface">
              <div className="px-3.5 pt-2.5 pb-1.5 text-[13.5px] text-subtle">
                {asking
                  ? 'Aguardando a sua aprovação…'
                  : busy
                    ? 'Enviar para a fila…'
                    : 'Mensagem…'}
              </div>
              <div className="flex items-center gap-1.5 px-2 pb-2">
                <span className="flex size-7 items-center justify-center rounded-full bg-hover text-subtle">
                  <Plus className="size-3.5" />
                </span>
                <span className="ml-auto hidden h-7 items-center gap-1.5 rounded-full bg-hover px-2.5 text-[12px] sm:flex">
                  <span className="text-subtle">Claude Code</span>
                  <span className="text-faint">·</span>
                  <span className="font-medium text-fg">Opus 5.5</span>
                </span>
                <span
                  className="ml-auto flex h-7 items-center gap-1 px-1 sm:ml-0"
                  title="Cota da assinatura"
                >
                  <QuotaRings session={38} week={61} />
                </span>
                <span className="flex size-7 items-center justify-center rounded-full bg-hover text-subtle">
                  <Mic className="size-3.5" />
                </span>
                <span
                  className={cx(
                    'flex size-7 items-center justify-center rounded-full',
                    busy ? 'bg-action text-on-action' : 'bg-hover text-faint'
                  )}
                >
                  {busy ? (
                    <Square className="size-3 fill-current" />
                  ) : (
                    <ArrowUp className="size-3.5" />
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
