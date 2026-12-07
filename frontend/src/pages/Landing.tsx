// Página inicial (só com `features.landing`): "claro por fora, poderoso por dentro". Vidro e a faixa
// de luz do ícone; o app ao vivo logo abaixo do título; o resto enxuto: transparência (a request
// exata), o que o agente faz, por dentro (capturas), sync cifrado, download e self-host.
// Os demos ficam em ./landing/.
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import {
  ArrowRight,
  Bot,
  Boxes,
  Brain,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronRight,
  CloudSun,
  Cpu,
  Download,
  FolderOpen,
  Globe,
  KeyRound,
  Laptop,
  Loader2,
  Menu,
  PhoneOff,
  Plug,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  UserRound,
  X
} from 'lucide-react'
import { AppIcon, Wordmark } from '../components/Logo'
import { CopyButton, cx } from '../components/ui'
import { formatBytes, formatDate } from '../lib/format'
import {
  type Asset,
  DEFAULT_RELEASES,
  detectOS,
  fetchLatestRelease,
  type OS,
  type Release
} from '../lib/releases'
import { useSession } from '../state/session'
import { LiveDemo, QuotaRings } from './landing/LiveDemo'
import { ApprovalDemo } from './landing/ApprovalDemo'
import { RequestInspector } from './landing/RequestInspector'
import { CryptoPlayground } from './landing/CryptoPlayground'
import { Gallery } from './landing/Gallery'
import { Marquee } from './landing/fx'
import { useInView, useReveal } from './landing/hooks'
import './landing/landing.css'

function GithubIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  )
}

const REPO_URL = 'https://github.com/ezenere/ClearChatDesktop'
const SERVER_REPO_URL = 'https://github.com/ezenere/ClearChatWebsite'

const STACK = [
  'OpenRouter',
  'Anthropic',
  'OpenAI-compatible',
  'Claude Code',
  'ChatGPT',
  'Antigravity',
  'MCP',
  'Agent Skills',
  'ElevenLabs',
  'Groq',
  'Kokoro',
  'whisper.cpp',
  'XTTS-v2',
  'Qwen3-TTS',
  'Silero VAD',
  'DuckDuckGo',
  'Brave',
  'Exa',
  'Tavily',
  'Open-Meteo'
]

const ENGINES: { name: string; how: string; text: string }[] = [
  {
    name: 'Claude Code',
    how: 'CLI `claude`',
    text: 'Com o plano do Claude que você já assina, pelo Claude Code instalado no computador.'
  },
  {
    name: 'ChatGPT',
    how: 'Sign in with ChatGPT',
    text: 'Entre com a sua conta no navegador e use os modelos do seu plano, sem chave de API.'
  },
  {
    name: 'Antigravity',
    how: 'CLI `agy`',
    text: 'Com a sua conta do Google, pelo Antigravity instalado no computador.'
  }
]

const MORE: { icon: ReactNode; title: string; text: string }[] = [
  {
    icon: <Sparkles />,
    title: 'Qualquer provedor',
    text: 'OpenAI-compatible, OpenRouter e Anthropic nativa. Parâmetros que o modelo não aceita somem das configurações e não vão na request.'
  },
  {
    icon: <Brain />,
    title: 'Memória modular',
    text: 'Coleções por categoria — perfil, tópicos, pessoas —, ligadas por chat ou por persona.'
  },
  {
    icon: <Boxes />,
    title: 'Skills',
    text: 'Formato Agent Skills (pasta com `SKILL.md`), carregadas sob demanda, sem inflar o contexto.'
  },
  {
    icon: <UserRound />,
    title: 'Personas',
    text: 'Prompt, modelo, memórias, conectores e voz por persona. Troque de especialista em um clique.'
  },
  {
    icon: <Globe />,
    title: 'Pesquisa na web',
    text: 'DuckDuckGo, Brave, Exa e Tavily, com ordem e fallback configuráveis.'
  },
  {
    icon: <CalendarClock />,
    title: 'Agendamentos',
    text: 'Lembretes e tools num horário, daqui a pouco ou a cada X minutos. O agente agenda, você aprova.'
  },
  {
    icon: <CloudSun />,
    title: 'Tempo e lugares',
    text: 'Previsão do tempo sem chave (Open-Meteo) ou pelo Google, e lugares próximos pelo Google Maps.'
  },
  {
    icon: <FolderOpen />,
    title: 'Arquivos ao lado',
    text: 'Markdown, imagens, vídeos e PDFs que o agente apresenta abrem ao lado da conversa. `@` menciona arquivos.'
  },
  {
    icon: <Cpu />,
    title: 'Voz 100% local',
    text: 'Kokoro e whisper.cpp na CPU, ou XTTS-v2, Qwen3-TTS e faster-whisper na GPU, com vozes clonadas.'
  }
]

/** `trechos entre crases` viram <code>. */
function withCode(text: string): ReactNode {
  return text.split(/`([^`]+)`/).map((part, i) =>
    i % 2 ? (
      <code key={i} className="rounded-[4px] bg-hover px-1 py-px font-mono text-[0.88em] text-fg">
        {part}
      </code>
    ) : (
      part
    )
  )
}

function Section({
  id,
  title,
  intro,
  children,
  className
}: {
  id?: string
  title: ReactNode
  intro?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section
      id={id}
      className={cx('relative isolate scroll-mt-16 px-4 py-20 sm:px-6 sm:py-28', className)}
    >
      <div className="mx-auto max-w-6xl">
        <h2
          data-reveal
          className="max-w-3xl text-[34px] leading-[1.04] font-semibold tracking-[-0.035em] text-balance sm:text-[52px]"
        >
          {title}
        </h2>
        {intro && (
          <p
            data-reveal
            className="mt-5 max-w-2xl text-[16px] leading-relaxed text-muted sm:text-[17.5px]"
          >
            {intro}
          </p>
        )}
        <div className="mt-12 sm:mt-16">{children}</div>
      </div>
    </section>
  )
}

/** Cartão de vidro do bento: título, texto e uma vista ao vivo. */
function BentoCard({
  title,
  text,
  children,
  className,
  id
}: {
  title: string
  text: ReactNode
  children?: ReactNode
  className?: string
  id?: string
}) {
  return (
    <article
      id={id}
      data-reveal
      className={cx(
        'lp-glass lp-edge flex scroll-mt-24 flex-col gap-5 overflow-hidden rounded-[24px] p-5 sm:p-6',
        className
      )}
    >
      <div>
        <h3 className="text-[19px] font-semibold tracking-[-0.015em]">{title}</h3>
        <p className="mt-1.5 max-w-xl text-[14.5px] leading-relaxed text-muted">{text}</p>
      </div>
      {children}
    </article>
  )
}

// ---------- vistas ao vivo do bento ----------

const SUBAGENTS = [
  { title: 'Mapear usos do parser', model: 'Haiku 5.5', at: 1500 },
  { title: 'Ler a especificação do SSE', model: 'Sonnet 5.5', at: 2700 },
  { title: 'Rodar a suíte inteira', model: 'Haiku 5.5', at: 3800 }
]

function SubagentsView() {
  const [ref, inView] = useInView<HTMLDivElement>()
  const [tick, setTick] = useState(0)
  const [cycle, setCycle] = useState(0)
  useEffect(() => {
    if (!inView) return
    const t0 = Date.now()
    const id = setInterval(() => {
      const ms = Date.now() - t0
      if (ms > 7200) setCycle((c) => c + 1)
      else setTick(ms)
    }, 120)
    return () => clearInterval(id)
  }, [inView, cycle])
  const all = SUBAGENTS.every((s) => tick >= s.at)
  return (
    <div ref={ref} className="mt-auto space-y-1.5" aria-hidden>
      {SUBAGENTS.map((s) => {
        const ok = tick >= s.at
        return (
          <div key={s.title} className="flex h-10 items-center gap-2.5 rounded-xl bg-hover px-3">
            <Bot className="size-4 shrink-0 text-subtle" />
            <span className="min-w-0 flex-1 truncate text-[13px] text-fg">{s.title}</span>
            <span className="hidden h-5 shrink-0 items-center rounded-full bg-hover px-2 text-[11px] text-muted sm:inline-flex">
              {s.model}
            </span>
            {ok ? (
              <Check className="size-4 shrink-0 text-success" />
            ) : (
              <Loader2 className="size-4 shrink-0 animate-spin text-subtle" />
            )}
          </div>
        )
      })}
      <p
        className={cx(
          'flex items-center gap-2 px-1 pt-1 text-[12.5px] transition-opacity duration-500',
          all ? 'text-muted opacity-100' : 'opacity-0'
        )}
      >
        <span className="size-1.5 rounded-full bg-accent-strong" />O agente principal acordou com 3
        resultados.
      </p>
    </div>
  )
}

const CALL_LINES = [
  'Roda os testes de novo e me fala o resultado.',
  'Hmm, deixa eu ver aqui…',
  'Passaram os 13. Quer que eu abra o PR?'
]

function VoiceView() {
  const [ref, inView] = useInView<HTMLDivElement>()
  const [n, setN] = useState(0)
  const [secs, setSecs] = useState(159)
  useEffect(() => {
    if (!inView) return
    const a = setInterval(() => setN((x) => (x + 1) % CALL_LINES.length), 2600)
    const b = setInterval(() => setSecs((x) => x + 1), 1000)
    return () => {
      clearInterval(a)
      clearInterval(b)
    }
  }, [inView])
  const agent = n > 0
  return (
    <div ref={ref} className="mt-auto space-y-3" aria-hidden>
      <p key={n} className="ld-in min-h-[44px] text-[15px] leading-snug text-fg">
        <span className="mr-1.5 text-[12px] text-subtle">{agent ? 'Agente' : 'Você'}</span>“
        {CALL_LINES[n]}”
      </p>
      <div className="flex h-11 items-center gap-3 rounded-full bg-hover pr-1.5 pl-4">
        <span
          className={cx(
            'lp-wave flex h-4 items-center gap-[3px]',
            agent ? 'text-accent-strong' : 'text-success'
          )}
        >
          {[0.9, 0.5, 1, 0.65, 0.85, 0.4, 0.75].map((h, i) => (
            <span key={i} style={{ height: `${h * 100}%`, animationDelay: `${i * 0.11}s` }} />
          ))}
        </span>
        <span className="text-[13px] text-fg">{agent ? 'Falando…' : 'Ouvindo…'}</span>
        <span className="font-mono text-[12px] text-subtle tabular-nums">
          {String(Math.floor(secs / 60)).padStart(2, '0')}:{String(secs % 60).padStart(2, '0')}
        </span>
        <span className="ml-auto flex h-8 items-center gap-1.5 rounded-full bg-danger/15 px-3 text-[12.5px] font-medium text-danger">
          <PhoneOff className="size-3.5" /> Encerrar
        </span>
      </div>
    </div>
  )
}

function SubscriptionView() {
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.05fr] [&>*]:min-w-0">
      <ul className="space-y-1">
        {ENGINES.map((e) => (
          <li key={e.name} className="rounded-xl px-1 py-2">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 className="text-[15px] font-semibold">{e.name}</h3>
              <span className="text-[12px] text-subtle">{withCode(e.how)}</span>
            </div>
            <p className="mt-0.5 text-[13.5px] leading-relaxed text-muted">{e.text}</p>
          </li>
        ))}
      </ul>
      {/* o seletor de modelo e a cota, como no campo de mensagem do app */}
      <div className="flex flex-col justify-end gap-2">
        <div className="rounded-card bg-elevated p-3 shadow-popover" aria-hidden>
          <p className="text-[12.5px] text-subtle">Modelo</p>
          <div className="field mt-1.5 flex items-center gap-1.5">
            <span className="text-subtle">Claude Code</span>
            <span className="text-faint">·</span>
            <span className="text-fg">Claude Opus 5.5</span>
            <ChevronDown className="ml-auto size-4 text-subtle" />
          </div>
          <p className="mt-1.5 text-[12px] text-subtle">1M ctx · tools</p>
          <p className="mt-3 text-[12.5px] text-fg">
            Raciocínio <span className="font-mono text-[11.5px] text-subtle">reasoning_effort</span>
          </p>
          <div className="seg mt-1.5 flex w-full">
            {['padrão', 'low', 'medium', 'high', 'max'].map((x) => (
              <span key={x} className="seg-item flex-1 px-1" data-selected={x === 'high'}>
                {x}
              </span>
            ))}
          </div>
          <p className="mt-2 flex items-center gap-1 text-[12.5px] text-muted">
            Mais opções do modelo <ChevronRight className="size-3.5 text-subtle" />
          </p>
        </div>
        <div className="flex h-11 items-center gap-2 rounded-card border border-border-strong bg-surface px-2">
          <span className="flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-hover px-2.5 text-[12px] whitespace-nowrap">
            <span className="text-subtle">Claude Code</span>
            <span className="font-medium text-fg">Opus 5.5</span>
          </span>
          <span className="ml-auto truncate text-[12px] text-subtle">
            sessão 38%<span className="hidden sm:inline"> · semana 61%</span>
          </span>
          <QuotaRings session={38} week={61} className="size-5" />
        </div>
      </div>
    </div>
  )
}

const CONNECTORS = [
  { name: 'github', how: 'remoto · OAuth', tools: 12 },
  { name: 'postgres', how: 'local · stdio', tools: 4 },
  { name: 'linear', how: 'remoto · OAuth', tools: 9 },
  { name: 'filesystem', how: 'local · stdio', tools: 7 }
]

function ConnectorsView() {
  return (
    <div className="mt-auto space-y-1.5" aria-hidden>
      {CONNECTORS.map((c) => (
        <div key={c.name} className="flex h-10 items-center gap-2.5 rounded-xl bg-hover px-3">
          <Plug className="size-4 shrink-0 text-subtle" />
          <span className="font-mono text-[12.5px] text-fg">{c.name}</span>
          <span className="min-w-0 truncate text-[12px] text-subtle">{c.how}</span>
          <span className="ml-auto shrink-0 text-[12px] text-subtle tabular-nums">
            {c.tools} tools
          </span>
          <span className="size-1.5 shrink-0 rounded-full bg-success" />
        </div>
      ))}
    </div>
  )
}

// ---------- download ----------

function osLabel(os: OS): string {
  return os === 'windows' ? 'Windows' : os === 'mac' ? 'macOS' : os === 'linux' ? 'Linux' : ''
}

function primaryAsset(os: OS, r: Release | null): Asset | undefined {
  if (!r) return undefined
  if (os === 'windows') return r.windows
  if (os === 'mac') return r.macArm ?? r.macX64
  if (os === 'linux') return r.appImage ?? r.deb
  return undefined
}

const PILL =
  'press inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-[14.5px] font-medium whitespace-nowrap'

function DownloadCta({
  os,
  release,
  downloadUrl
}: {
  os: OS
  release: Release | null
  downloadUrl: string
}) {
  const desktop = os === 'windows' || os === 'mac' || os === 'linux'
  const asset = primaryAsset(os, release)
  const href = asset?.url ?? release?.pageUrl ?? downloadUrl
  return (
    <div className="flex flex-col items-stretch justify-center gap-2.5 sm:flex-row sm:items-center">
      <a
        href={desktop ? href : '#download'}
        className={cx(PILL, 'bg-action text-on-action hover:bg-action-hover')}
        {...(desktop ? { rel: 'noopener' } : {})}
      >
        <Download className="size-4" />
        {desktop ? `Baixar para ${osLabel(os)}` : 'Baixar o app'}
      </a>
      <a href="#download" className={cx(PILL, 'lp-pill text-fg hover:bg-hover')}>
        Todas as plataformas
      </a>
    </div>
  )
}

function AssetLink({ asset, label, fallback }: { asset?: Asset; label: string; fallback: string }) {
  return (
    <a
      href={asset?.url ?? fallback}
      rel="noopener"
      className="group flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-hover"
    >
      <span className="min-w-0">
        <span className="block text-[14px] font-medium text-fg">{label}</span>
        <span className="block truncate font-mono text-[11.5px] text-subtle">
          {asset ? `${asset.name} · ${formatBytes(asset.size)}` : 'na página de releases'}
        </span>
      </span>
      <Download className="size-4 shrink-0 text-subtle transition-transform group-hover:translate-y-0.5 group-hover:text-fg" />
    </a>
  )
}

function Downloads({
  release,
  downloadUrl,
  os
}: {
  release: Release | null
  downloadUrl: string
  os: OS
}) {
  const page = release?.pageUrl ?? downloadUrl
  const cards = [
    {
      os: 'windows' as const,
      title: 'Windows',
      note: 'Instalador .exe (x64)',
      links: [{ label: 'Instalador', asset: release?.windows }]
    },
    {
      os: 'mac' as const,
      title: 'macOS',
      note: 'Imagem .dmg',
      links: [
        { label: 'Apple Silicon (M1+)', asset: release?.macArm },
        { label: 'Intel', asset: release?.macX64 }
      ]
    },
    {
      os: 'linux' as const,
      title: 'Linux',
      note: 'AppImage, .deb, pacman e .tar.gz',
      links: [
        { label: 'AppImage', asset: release?.appImage },
        { label: 'Debian / Ubuntu (.deb)', asset: release?.deb },
        { label: 'Arch (pacman)', asset: release?.pacman },
        { label: '.tar.gz', asset: release?.tarGz }
      ]
    }
  ]
  return (
    <>
      <div className="grid gap-4 md:grid-cols-3 [&>*]:min-w-0">
        {cards.map((c, k) => (
          <div
            key={c.os}
            data-reveal
            style={{ transitionDelay: `${k * 70}ms` }}
            className={cx(
              'lp-glass flex flex-col rounded-[24px] p-3',
              os === c.os && 'lp-edge ring-1 ring-accent/40'
            )}
          >
            <div className="flex items-center justify-between px-3 pt-2">
              <h3 className="flex items-center gap-2 text-[17px] font-semibold">
                <Laptop className="size-4 text-subtle" /> {c.title}
              </h3>
              {os === c.os && (
                <span className="inline-flex h-5 items-center rounded-full bg-accent-soft px-2 text-[11px] font-medium text-accent-strong">
                  seu sistema
                </span>
              )}
            </div>
            <p className="mt-0.5 mb-2 px-3 text-[13px] text-subtle">{c.note}</p>
            <div className="space-y-0.5">
              {c.links.map((l) => (
                <AssetLink key={l.label} label={l.label} asset={l.asset} fallback={page} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <div
        data-reveal
        className="lp-glass mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[20px] px-6 py-4"
      >
        <Smartphone className="size-4 text-subtle" />
        <h3 className="text-[15px] font-semibold">Android</h3>
        <span className="inline-flex h-5 items-center rounded-full bg-hover px-2 text-[11px] font-medium text-muted">
          em breve
        </span>
        <p className="min-w-0 flex-1 basis-64 text-[13.5px] text-subtle">
          O app para celular está chegando. Até lá, o painel da conta funciona no navegador do
          celular.
        </p>
      </div>
      <p className="mt-6 text-center text-[13px] text-subtle">
        {release?.version ? (
          <>
            Versão <span className="font-mono text-muted">{release.version}</span>
            {release.publishedAt && <> · publicada em {formatDate(release.publishedAt)}</>} ·{' '}
          </>
        ) : null}
        <a href={page} rel="noopener" className="text-accent-strong hover:underline">
          Ver todas as versões e notas no GitHub
        </a>
      </p>
    </>
  )
}

/**
 * Âncoras internas ("#download"): com `<base href>` (caminho de base do self-host) o navegador as
 * resolveria contra a base — e perderia a query. Rolamos na própria página.
 */
function onAnchorClick(e: MouseEvent<HTMLDivElement>) {
  const a = (e.target as HTMLElement).closest('a')
  const href = a?.getAttribute('href')
  if (!href || !href.startsWith('#') || e.defaultPrevented || e.metaKey || e.ctrlKey) return
  e.preventDefault()
  if (href === '#topo') window.scrollTo({ top: 0, behavior: 'smooth' })
  else
    document.getElementById(href.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  history.replaceState(history.state, '', location.pathname + location.search + href)
}

export default function Landing() {
  const { info, phase } = useSession()
  const [release, setRelease] = useState<Release | null>(null)
  const [os] = useState<OS>(() => detectOS())
  const [menu, setMenu] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const downloadUrl = info?.links.download || DEFAULT_RELEASES
  const name = info?.name ?? 'ClearChat'
  const signupOpen = !!info?.features.signupOpen
  const loggedIn = phase === 'locked' || phase === 'unlocked' || phase === 'needs_setup'
  useReveal(rootRef)

  useEffect(() => {
    let alive = true
    void fetchLatestRelease(downloadUrl).then((r) => alive && setRelease(r))
    return () => {
      alive = false
    }
  }, [downloadUrl])

  // Chegando com âncora (ex.: "Baixar o app" do painel → /#download), rola até a seção.
  const { hash } = useLocation()
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [hash])

  useEffect(() => {
    document.title =
      name === 'ClearChat'
        ? 'ClearChat — claro por fora, poderoso por dentro'
        : `${name} · ClearChat`
  }, [name])

  // cabeçalho transparente sobre o hero, vidro depois de rolar
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])

  const nav = [
    { href: '#transparencia', label: 'Transparência' },
    { href: '#recursos', label: 'Recursos' },
    { href: '#galeria', label: 'Por dentro' },
    { href: '#sync', label: 'Sincronização' },
    { href: '#download', label: 'Download' },
    { href: '#self-host', label: 'Self-host' }
  ]
  const ghostPill =
    'press inline-flex h-9 items-center justify-center rounded-full px-4 text-[13.5px] font-medium text-muted hover:bg-hover hover:text-fg'
  const actionPill =
    'press inline-flex h-9 items-center justify-center rounded-full bg-action px-4 text-[13.5px] font-medium text-on-action hover:bg-action-hover'
  const authButtons = loggedIn ? (
    <Link to="/app" className={actionPill}>
      Abrir painel
    </Link>
  ) : (
    <>
      <Link to="/login" className={ghostPill}>
        Entrar
      </Link>
      {signupOpen && (
        <Link to="/signup" className={actionPill}>
          Criar conta
        </Link>
      )}
    </>
  )

  return (
    <div
      ref={rootRef}
      className="landing min-h-dvh overflow-x-clip"
      data-page-root
      onClick={onAnchorClick}
    >
      {/* ---------------- cabeçalho ---------------- */}
      <header
        className={cx(
          'sticky top-0 z-40 transition-[background-color,border-color] duration-300',
          scrolled || menu
            ? 'border-b border-border bg-[color-mix(in_srgb,var(--lp-bg)_72%,transparent)] backdrop-blur-xl'
            : 'border-b border-transparent'
        )}
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <a href="#topo" className="rounded-lg" aria-label={name}>
            <Wordmark name={name} />
          </a>
          <nav
            className="lp-pill hidden items-center gap-0.5 rounded-full p-1 lg:flex"
            aria-label="Seções"
          >
            {nav.map((n) => (
              <a
                key={n.href}
                href={n.href}
                className="flex h-8 items-center rounded-full px-3.5 text-[13.5px] text-muted hover:bg-hover hover:text-fg"
              >
                {n.label}
              </a>
            ))}
          </nav>
          <div className="hidden items-center gap-1 md:flex">
            <a
              href={REPO_URL}
              className="press flex size-9 items-center justify-center rounded-full text-muted hover:bg-hover hover:text-fg"
              aria-label="GitHub"
              rel="noopener"
            >
              <GithubIcon className="size-4" />
            </a>
            {authButtons}
          </div>
          <button
            className="lp-pill flex size-9 items-center justify-center rounded-full text-muted md:hidden"
            onClick={() => setMenu((m) => !m)}
            aria-label="Menu"
            aria-expanded={menu}
          >
            {menu ? <X className="size-4" /> : <Menu className="size-4" />}
          </button>
        </div>
        {menu && (
          <div className="animate-fade-in border-t border-border px-4 py-3 md:hidden">
            <nav className="grid gap-0.5" aria-label="Seções">
              {nav.map((n) => (
                <a
                  key={n.href}
                  href={n.href}
                  onClick={() => setMenu(false)}
                  className="flex h-10 items-center rounded-xl px-3 text-[15px] text-muted hover:bg-hover hover:text-fg"
                >
                  {n.label}
                </a>
              ))}
              <a
                href={REPO_URL}
                rel="noopener"
                className="flex h-10 items-center rounded-xl px-3 text-[15px] text-muted hover:bg-hover hover:text-fg"
              >
                GitHub
              </a>
            </nav>
            <div className="mt-3 flex gap-2 border-t border-border pt-3 [&>a]:flex-1">
              {authButtons}
            </div>
          </div>
        )}
      </header>

      {/* ---------------- hero ---------------- */}
      <section id="topo" className="relative isolate px-4 pt-10 pb-8 sm:px-6 sm:pt-14">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[1200px]">
          {/* a faixa de luz atravessa o ícone no mesmo ângulo da faixa dentro do vidro */}
          <div className="absolute top-[78px] left-1/2 size-0 sm:top-[98px]">
            <div className="lp-beam" />
            <div className="lp-beam lp-beam-core" />
          </div>
          <div
            className="lp-light lp-light-violet"
            style={{ left: '4%', top: 640, width: 560, height: 460 }}
          />
          <div
            className="lp-light lp-light-cool"
            style={{ right: '2%', top: 760, width: 520, height: 420 }}
          />
          <div
            className="lp-light lp-light-warm"
            style={{ left: '38%', top: 980, width: 420, height: 320 }}
          />
        </div>
        <div className="mx-auto max-w-4xl text-center">
          <AppIcon className="hero-in mx-auto size-[76px] drop-shadow-[0_10px_30px_rgb(0_0_0/0.35)] sm:size-[84px]" />
          <a
            href="#assinaturas"
            className="hero-in lp-pill group mt-7 inline-flex h-8 items-center gap-2 rounded-full pr-3 pl-1 text-[12.5px] text-muted [animation-delay:60ms] hover:text-fg"
          >
            <span className="inline-flex h-6 items-center rounded-full bg-action px-2.5 text-[11px] font-semibold text-on-action">
              Novo
            </span>
            <span className="sm:hidden">A sua assinatura do Claude e do ChatGPT</span>
            <span className="hidden sm:inline">
              A sua assinatura do Claude, ChatGPT ou Antigravity
            </span>
            <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
          </a>
          <h1 className="hero-in mt-5 text-[44px] leading-[1.0] font-semibold tracking-[-0.045em] text-balance [animation-delay:120ms] sm:text-[68px] lg:text-[80px]">
            Claro por fora.
            <br />
            <span className="lp-spectrum-text">Poderoso por dentro.</span>
          </h1>
          <p className="hero-in mx-auto mt-5 max-w-[700px] text-[16.5px] leading-relaxed text-muted [animation-delay:180ms] sm:text-[18px]">
            Um chat com IA que mostra cada passo do agente — e um agente que faz de verdade:
            ferramentas com a sua aprovação, subagentes, memória, conectores MCP e voz. Com qualquer
            provedor, a assinatura que você já paga ou tudo local.
          </p>
          <div className="hero-in mt-8 [animation-delay:240ms]">
            <DownloadCta os={os} release={release} downloadUrl={downloadUrl} />
          </div>
          <p className="hero-in mt-4 text-[12.5px] text-subtle [animation-delay:300ms]">
            {release?.version ? `Versão ${release.version} · ` : ''}grátis · código aberto · sem
            conta obrigatória
          </p>
        </div>
        <div className="hero-in mx-auto mt-12 max-w-6xl [animation-delay:420ms] sm:mt-14">
          <LiveDemo />
          <p className="mt-4 text-center text-[13px] text-subtle">
            Isto é o app de verdade, em HTML: abra um passo para ver o que ele fez, decida a
            aprovação e passe o mouse nas faixas para ver tokens, cache e custo.
          </p>
        </div>
      </section>

      {/* ---------------- letreiro ---------------- */}
      <div className="py-8">
        <Marquee items={STACK} className="font-mono text-[13px] text-subtle" />
      </div>

      {/* ---------------- transparência ---------------- */}
      <Section
        id="transparencia"
        title={
          <>
            Nada escondido. <br className="hidden sm:block" />
            <span className="text-subtle">Você vê o que vai para o modelo.</span>
          </>
        }
        intro="Cada passo do agente fica no trilho, cada ferramenta mostra o que recebeu e o que devolveu, e “Ver request” abre o body exato — persona, memória, ferramentas, parâmetros. Tokens, cache e custo em cada resposta."
      >
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
          <div
            className="lp-light lp-light-cool"
            style={{ right: '-6%', top: '30%', width: 560, height: 520 }}
          />
        </div>
        <div data-reveal>
          <RequestInspector />
        </div>
      </Section>

      {/* ---------------- recursos ---------------- */}
      <Section
        id="recursos"
        title={
          <>
            Simples de usar. <span className="text-subtle">Capaz de verdade.</span>
          </>
        }
        intro="O agente roda comandos, lê e escreve arquivos, pesquisa, delega e lembra — sempre dentro da política que você definiu para cada ferramenta."
      >
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
          <div
            className="lp-light lp-light-violet"
            style={{ left: '-4%', top: '18%', width: 620, height: 560 }}
          />
          <div
            className="lp-light lp-light-warm"
            style={{ right: '4%', top: '52%', width: 460, height: 420 }}
          />
        </div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
          <BentoCard
            title="Ferramentas com aprovação"
            text={
              <>
                Uma política por ferramenta — sempre, perguntar, listas ou Smart-Approve — e cada
                pedaço de {withCode('`a && b | c`')} julgado separadamente: um {withCode('`| sh`')}{' '}
                escondido não passa. Experimente.
              </>
            }
            className="md:col-span-2 lg:row-span-2"
          >
            <div className="min-h-[330px] flex-1 sm:min-h-[400px]">
              <ApprovalDemo />
            </div>
          </BentoCard>
          <BentoCard
            title="Subagentes"
            text="Em paralelo, cada um com o seu modelo, em segundo plano. Quando terminam, acordam o agente principal."
          >
            <SubagentsView />
          </BentoCard>
          <BentoCard
            id="voz"
            title="Ligue para o seu agente"
            text="A transcrição começa enquanto você fala, a voz sai antes da resposta terminar e você interrompe quando quiser — com as mesmas ferramentas do chat."
          >
            <VoiceView />
          </BentoCard>
          <BentoCard
            id="assinaturas"
            title="Use a assinatura que você já paga"
            text="Claude Code, ChatGPT e Antigravity entram como provedores, com as ferramentas, a memória e a voz do ClearChat. A cota fica à vista no campo de mensagem."
            className="md:col-span-2"
          >
            <SubscriptionView />
          </BentoCard>
          <BentoCard
            title="Conectores MCP"
            text="Servidores locais (stdio) ou remotos com login OAuth, importados do Claude Desktop e ligados por persona."
          >
            <ConnectorsView />
          </BentoCard>
        </div>

        <ul className="mt-16 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-3">
          {MORE.map((f, k) => (
            <li
              key={f.title}
              data-reveal
              style={{ transitionDelay: `${(k % 3) * 60}ms` }}
              className="border-t border-border pt-5"
            >
              <h3 className="flex items-center gap-2.5 text-[15.5px] font-semibold [&>svg]:size-4 [&>svg]:text-subtle">
                {f.icon}
                {f.title}
              </h3>
              <p className="mt-2 text-[14px] leading-relaxed text-muted">{withCode(f.text)}</p>
            </li>
          ))}
        </ul>
      </Section>

      {/* ---------------- galeria ---------------- */}
      <Section
        id="galeria"
        title={
          <>
            Por dentro. <span className="text-subtle">Tudo no lugar.</span>
          </>
        }
        intro="Telas do app como elas são: aprovações, chamada de voz, perguntas do agente, arquivos, conectores e configurações — no tema do seu sistema."
      >
        <Gallery />
      </Section>

      {/* ---------------- sync ---------------- */}
      <Section
        id="sync"
        title="Seus chats em todos os dispositivos. Legíveis só para você."
        intro={`Com uma conta em ${name}, conversas, provedores, personas, memórias e conectores sincronizam entre os seus computadores — cifrados ponta a ponta antes de sair de cada um. Digite abaixo: a cifragem é real, feita agora no seu navegador.`}
      >
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
          <div
            className="lp-light lp-light-violet"
            style={{ left: '30%', top: '36%', width: 640, height: 420 }}
          />
        </div>
        <div data-reveal>
          <CryptoPlayground />
        </div>
        <ul className="mt-14 grid gap-x-10 gap-y-9 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: <KeyRound />,
              title: 'A senha nunca sai do dispositivo',
              text: 'Ela deriva a chave (Argon2id) que abre os seus dados. O servidor guarda só envelopes AES-256-GCM.'
            },
            {
              icon: <ShieldCheck />,
              title: 'Chave de recuperação',
              text: 'Gerada no seu navegador e mostrada uma única vez. Sem ela e sem a senha, ninguém lê nada.'
            },
            {
              icon: <Terminal />,
              title: 'O chat roda onde as ferramentas estão',
              text: 'Cada conversa executa num dispositivo; os outros assistem ao vivo e enviam comandos.'
            },
            {
              icon: <Smartphone />,
              title: 'No celular, em breve',
              text: 'O app para Android está chegando. Até lá, o painel da conta funciona no navegador.'
            }
          ].map((p, k) => (
            <li
              key={p.title}
              data-reveal
              style={{ transitionDelay: `${k * 70}ms` }}
              className="border-t border-border pt-5"
            >
              <h3 className="flex items-center gap-2.5 text-[15.5px] font-semibold [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-subtle">
                {p.icon}
                {p.title}
              </h3>
              <p className="mt-2 text-[14px] leading-relaxed text-muted">{p.text}</p>
            </li>
          ))}
        </ul>
        {!loggedIn && (
          <div className="mt-12 flex flex-col justify-center gap-2.5 sm:flex-row" data-reveal>
            {signupOpen && (
              <Link
                to="/signup"
                className={cx(PILL, 'bg-action text-on-action hover:bg-action-hover')}
              >
                Criar conta grátis
              </Link>
            )}
            <Link to="/login" className={cx(PILL, 'lp-pill text-fg hover:bg-hover')}>
              Entrar
            </Link>
          </div>
        )}
      </Section>

      {/* ---------------- download ---------------- */}
      <Section
        id="download"
        title="Baixe o ClearChat."
        intro="Funciona sozinho, sem conta. A sincronização é opcional e pode ser ligada depois nas configurações."
      >
        <Downloads release={release} downloadUrl={downloadUrl} os={os} />
      </Section>

      {/* ---------------- self-host ---------------- */}
      <Section
        id="self-host"
        title="Prefere o seu próprio servidor?"
        intro="O servidor de sync é código aberto e roda em qualquer máquina com Docker — inclusive na sua rede local, com ou sem domínio. No app: Configurações → Conta → Servidor → Self-host."
      >
        <div className="grid gap-8 lg:grid-cols-[1.2fr_1fr] [&>*]:min-w-0">
          <div data-reveal className="lp-window lp-edge overflow-hidden rounded-[20px]">
            <div className="flex items-center justify-between border-b border-border py-2 pr-2 pl-4">
              <span className="font-mono text-[12px] text-subtle">terminal</span>
              <CopyButton
                text={`git clone ${SERVER_REPO_URL}.git && cd ClearChatWebsite\ncp .env.example .env   # PUBLIC_BASE_URL, segredos, SMTP\ndocker compose --profile edge up -d --build`}
                variant="ghost"
              />
            </div>
            <pre className="overflow-x-auto p-4 font-mono text-[12.5px] leading-relaxed text-muted">
              <span className="text-accent-strong">$ </span>git clone {SERVER_REPO_URL}.git{'\n'}
              <span className="text-accent-strong">$ </span>cd ClearChatWebsite && cp .env.example
              .env
              {'\n'}
              <span className="text-faint">
                # PUBLIC_BASE_URL, segredos, SMTP (captcha é opcional)
              </span>
              {'\n'}
              <span className="text-accent-strong">$ </span>docker compose --profile edge up -d
              --build
              <span className="caret" aria-hidden />
            </pre>
          </div>
          <ul className="space-y-3 text-[14.5px] text-muted">
            {[
              'Zero-knowledge também no seu servidor: ele nunca vê senhas nem conteúdo.',
              'Postgres + API FastAPI + este site, com painel admin só em 127.0.0.1.',
              'Cadastro fechado com convites, cotas por usuário e captcha opcional.',
              'Funciona em sub-caminho (ex.: https://exemplo.com/clearchat).'
            ].map((t, k) => (
              <li
                key={t}
                className="flex gap-3"
                data-reveal
                style={{ transitionDelay: `${k * 60}ms` }}
              >
                <Check className="mt-0.5 size-4 shrink-0 text-success" />
                {t}
              </li>
            ))}
            <li className="pt-2" data-reveal>
              <a
                href={SERVER_REPO_URL}
                rel="noopener"
                className="inline-flex items-center gap-1.5 text-accent-strong hover:underline"
              >
                Guia de self-host no GitHub <ArrowRight className="size-3.5" />
              </a>
            </li>
          </ul>
        </div>
      </Section>

      {/* ---------------- chamada final ---------------- */}
      <section className="relative isolate overflow-hidden px-4 py-28 text-center sm:px-6 sm:py-36">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 [mask-image:linear-gradient(transparent,#000_30%,#000_70%,transparent)]"
        >
          <div className="absolute top-1/2 left-1/2 size-0">
            <div className="lp-beam" />
          </div>
        </div>
        <AppIcon className="mx-auto size-14" />
        <h2
          data-reveal
          className="mx-auto mt-6 max-w-3xl text-[38px] leading-[1.02] font-semibold tracking-[-0.045em] text-balance sm:text-[64px]"
        >
          A IA trabalha. <span className="lp-spectrum-text">Você vê tudo.</span>
        </h2>
        <p className="mt-4 text-[14px] text-subtle" data-reveal>
          Código aberto · Windows, macOS e Linux
        </p>
        <div data-reveal className="mt-9">
          <DownloadCta os={os} release={release} downloadUrl={downloadUrl} />
        </div>
      </section>

      {/* ---------------- rodapé ---------------- */}
      <footer className="border-t border-border px-4 py-10 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 text-[13px] text-subtle sm:flex-row">
          <div className="flex items-center gap-2.5">
            <AppIcon className="size-6" />
            <span>
              {name}
              {name !== 'ClearChat' && ' · uma instância do ClearChat'}
            </span>
          </div>
          <nav className="flex flex-wrap justify-center gap-x-5 gap-y-2" aria-label="Rodapé">
            <a href={REPO_URL} rel="noopener" className="hover:text-fg">
              GitHub
            </a>
            <a href={downloadUrl} rel="noopener" className="hover:text-fg">
              Releases
            </a>
            <a href={SERVER_REPO_URL} rel="noopener" className="hover:text-fg">
              Servidor
            </a>
            <Link to="/privacidade" className="hover:text-fg">
              Privacidade
            </Link>
            <Link to="/login" className="hover:text-fg">
              Entrar
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
