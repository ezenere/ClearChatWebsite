// Renderização somente leitura das mensagens de uma sessão (ApiMessage + MessageMeta do app), no
// desenho do chat do app (ClearChatDesktop/DESIGN.md §6): balão só do usuário, resposta do agente
// direto na folha, passos sem caixa e o TRILHO DO AGENTE (regras puras em ../lib/rail.ts, cópia do
// app; desenho como `RailItem`/`CallFoot` do MessageList do app). Sem streaming, rascunho, aprovação
// nem ações: o plano do trilho sai com `pending = false`.
import { useState, type ReactNode } from 'react'
import {
  Activity,
  ArrowRightLeft,
  AlarmClock,
  Ban,
  BookOpenText,
  Bot,
  Brain,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleStop,
  Clock,
  CloudSun,
  Cpu,
  FilePen,
  FilePlus,
  FileSearch,
  FileText,
  FolderSearch,
  FolderTree,
  Globe,
  History,
  ListChecks,
  MessageCircleQuestion,
  MessageSquareText,
  MessagesSquare,
  Mic,
  Paperclip,
  Phone,
  PhoneOff,
  Play,
  Scissors,
  ScrollText,
  Search,
  Send,
  Terminal,
  Volume2,
  Wrench,
  X,
  type LucideIcon
} from 'lucide-react'
import type { SiblingInfo } from '../data/branches'
import type { Entry } from '../data/repo'
import type { ContentPart, MessageMeta, MessagePlain, ToolCall } from '../data/schemas'
import {
  callMarkLabel,
  callMarkTooltip,
  formatCallDuration,
  formatSeconds,
  formatUsd,
  isVoiceCallMarker,
  readVoiceCallMark,
  readVoiceMeta,
  voiceMessageTitle,
  type VoiceMessageMeta
} from '../data/voice'
import { formatDateTime, modelLabel } from '../lib/format'
import { isInterruptMarker, modelSwitchIds } from '../lib/models'
import {
  callLines,
  planRail,
  SOLO_RAIL,
  type BlockKind,
  type BlockLine,
  type CallRail,
  type RailEntry
} from '../lib/rail'
import { CopyText, Markdown } from './Markdown'
import { cx } from './ui'
import './chat.css'

const MAX_TOOL_OUTPUT = 6000

function partsText(content: string | ContentPart[] | null | undefined): {
  text: string
  attachments: string[]
} {
  if (content == null) return { text: '', attachments: [] }
  if (typeof content === 'string') return { text: content, attachments: [] }
  const texts: string[] = []
  const attachments: string[] = []
  for (const p of content) {
    const att = (p as { _attachment?: { name?: string } })._attachment
    if (p.type === 'text' && typeof (p as { text?: unknown }).text === 'string') {
      if (att) attachments.push(att.name ?? 'arquivo de texto')
      else texts.push((p as { text: string }).text)
    } else if (p.type === 'image_url') attachments.push(att?.name ?? 'imagem')
    else if (p.type === 'file')
      attachments.push(
        att?.name ?? (p as { file?: { filename?: string } }).file?.filename ?? 'arquivo'
      )
    else if (p.type === 'input_audio') attachments.push(att?.name ?? 'áudio')
  }
  return { text: texts.join('\n\n'), attachments }
}

// ---------- formatação (pt-BR) ----------

const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined

/** Tokens compactos: 850 · 1,8k · 12k · 1,2M. */
function formatTokens(n: number): string {
  if (n < 1000) return String(Math.round(n))
  if (n < 10_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '').replace('.', ',')}k`
  if (n < 1_000_000) return `${Math.round(n / 1000)}k`
  return `${(n / 1_000_000)
    .toFixed(2)
    .replace(/\.?0+$/, '')
    .replace('.', ',')}M`
}

/** Contagem pt-BR: 850 · 1,2 mil · 123 mil · 1,2 mi. */
function formatCount(n: number): string {
  const v = Math.max(0, Math.round(n))
  const trim = (s: string) => s.replace(/,0$/, '')
  if (v < 1000) return String(v)
  if (v < 100_000) return `${trim((v / 1000).toFixed(1).replace('.', ','))} mil`
  if (v < 1_000_000) return `${Math.round(v / 1000)} mil`
  return `${trim((v / 1_000_000).toFixed(1).replace('.', ','))} mi`
}

/** Duração: <1 s · 4,2 s · 1 min 5 s. */
function formatElapsed(ms: number): string {
  if (ms < 1000) return '<1 s'
  return ms < 60_000 ? formatSeconds(ms) : formatCallDuration(ms)
}

const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })
const dayFmt = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short'
})
const dayYearFmt = new Intl.DateTimeFormat('pt-BR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric'
})

const dayKey = (ts: number): string => {
  const d = new Date(ts)
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
}

/** "Hoje" · "Ontem" · "qui., 15 de out." · "15 de out. de 2025". */
function dayLabel(ts: number, now: number): string {
  const a = new Date(ts)
  const b = new Date(now)
  const diff = Math.round(
    (Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
      Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) /
      86_400_000
  )
  if (diff === 0) return 'Hoje'
  if (diff === 1) return 'Ontem'
  return (a.getFullYear() === b.getFullYear() ? dayFmt : dayYearFmt).format(a)
}

/** Hora da mensagem ("14:28"), sempre à vista; data e hora completas no tooltip. */
function MsgTime({ ts }: { ts: number }) {
  if (!Number.isFinite(ts)) return null
  return (
    <time dateTime={new Date(ts).toISOString()} title={formatDateTime(ts)} className="msg-time">
      {timeFmt.format(ts)}
    </time>
  )
}

/** Usage da resposta (campos do app; o tipo do site só declara parte deles). */
function readUsage(meta: MessageMeta) {
  const u = meta.usage as Record<string, unknown> | undefined
  if (!u || typeof u !== 'object') return null
  return {
    prompt: num(u.promptTokens),
    completion: num(u.completionTokens),
    cached: num(u.cachedTokens),
    reasoning: num(u.reasoningTokens),
    cost: num(u.cost)
  }
}

/** Informações da chamada: modelo · tokens · cache · custo · tempo (12 `subtle`). */
function CallInfo({ meta }: { meta: MessageMeta }) {
  const u = readUsage(meta)
  const parts: { node: ReactNode; truncate?: boolean }[] = []
  // o nome do modelo (1.21.0), não a chave; a chave fica no title
  if (typeof meta.model === 'string' && meta.model)
    parts.push({
      truncate: true,
      node: (
        <span className="truncate" title={meta.model}>
          {modelLabel(meta.model, meta.modelName)}
        </span>
      )
    })
  if (u && (u.prompt != null || u.completion != null)) {
    const t = [
      u.prompt != null && `${formatTokens(u.prompt)} in`,
      u.completion != null && `${formatTokens(u.completion)} out`,
      u.cached ? `${formatTokens(u.cached)} cache` : null,
      u.reasoning ? `${formatTokens(u.reasoning)} raciocínio` : null
    ]
      .filter(Boolean)
      .join(' · ')
    parts.push({
      node: (
        <span className="tabular-nums" title="Tokens de entrada / saída / lidos do cache">
          {t}
        </span>
      )
    })
  }
  if (u?.cost != null)
    parts.push({ node: <span className="tabular-nums">{formatUsd(u.cost)}</span> })
  const d = num(meta.durationMs)
  if (d != null && d > 0)
    parts.push({ node: <span className="tabular-nums">{formatElapsed(d)}</span> })
  if (!parts.length) return null
  return (
    <span className="meta-reveal flex min-w-0 items-center gap-1.5 text-[12px] text-subtle">
      {parts.map((p, i) => (
        <span
          key={i}
          className={cx(
            'flex items-center gap-1.5',
            p.truncate ? 'min-w-0' : 'shrink-0 whitespace-nowrap'
          )}
        >
          {i > 0 && <span aria-hidden>·</span>}
          {p.node}
        </span>
      ))}
    </span>
  )
}

// ---------- passos ----------

/** Saída/argumentos num bloco de um tom só; textos enormes cortados com "Mostrar tudo". */
function StepBlock({ text }: { text: string }) {
  const [all, setAll] = useState(false)
  const long = text.length > MAX_TOOL_OUTPUT
  return (
    <>
      <pre className="step-block">
        {long && !all ? text.slice(0, MAX_TOOL_OUTPUT) + '\n…' : text}
      </pre>
      {long && (
        <button
          type="button"
          onClick={() => setAll((a) => !a)}
          className="mt-1.5 text-[12px] text-accent-strong hover:underline"
        >
          {all
            ? 'Mostrar menos'
            : `Mostrar tudo (${text.length.toLocaleString('pt-BR')} caracteres)`}
        </button>
      )}
    </>
  )
}

/** Seção do corpo do passo: rótulo 12 `subtle` + Copiar + bloco. */
function Section({ label, text, copy = true }: { label: string; text: string; copy?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="step-label mb-1">
        <span>{label}</span>
        {copy && <CopyText text={text} className="ml-auto" />}
      </div>
      <StepBlock text={text} />
    </div>
  )
}

/** Passo fora do trilho (compactação, prompt de sistema, resultado solto): chevron + ícone + nome. */
function Step({
  icon: Icon,
  title,
  meta,
  children
}: {
  icon: LucideIcon
  title: ReactNode
  meta?: ReactNode
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="chat-step">
      <button
        type="button"
        className="step-head"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <ChevronRight className="step-chevron" data-open={open} aria-hidden />
        <Icon className="step-icon" aria-hidden />
        <span className="step-name">{title}</span>
        {meta && <span className="step-sum">{meta}</span>}
      </button>
      {open && <div className="step-body">{children}</div>}
    </div>
  )
}

const TOOL_ICONS: Record<string, LucideIcon> = {
  list_dir: FolderTree,
  read_file: FileText,
  search_files: FileSearch,
  find_files: FolderSearch,
  write_file: FilePlus,
  edit_file: FilePen,
  shell: Terminal,
  bash: Terminal,
  process_start: Play,
  process_logs: ScrollText,
  process_list: Activity,
  process_stop: CircleStop,
  web_search: Search,
  browse_url: Globe,
  list_models: Cpu,
  delegate: Bot,
  delegate_task: Bot,
  list_chats: MessagesSquare,
  send_to_chat: Send,
  read_history: History,
  check_subagents: ListChecks,
  cancel_subagent: CircleStop,
  message_subagent: MessageSquareText,
  ask_user: MessageCircleQuestion,
  datetime: Clock,
  weather: CloudSun,
  schedule: AlarmClock,
  tool_search: BookOpenText
}

/** Resumo do cabeçalho em mono só quando é o que se copia (comando, caminho, URL). */
const MONO_SUMMARY = new Set([
  'shell',
  'bash',
  'process_start',
  'process_logs',
  'process_stop',
  'read_file',
  'write_file',
  'edit_file',
  'list_dir',
  'search_files',
  'find_files',
  'present_file',
  'browse_url'
])

function prettyArgs(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw
  }
}

function argSummary(raw: string): string {
  try {
    const o = JSON.parse(raw) as Record<string, unknown>
    const v = o.command ?? o.path ?? o.query ?? o.task ?? o.url ?? Object.values(o)[0]
    return typeof v === 'string' ? v : ''
  } catch {
    return ''
  }
}

/** Resultado de uma tool (a mensagem `role: 'tool'` que responde à chamada). */
interface ToolResult {
  text: string
  meta: MessageMeta
}

type StepStatus = 'ok' | 'error' | 'denied' | 'cancelled' | 'pending'

const STATUS_LABEL: Record<StepStatus, string> = {
  ok: 'ok',
  error: 'erro',
  denied: 'negada',
  cancelled: 'interrompida',
  pending: 'pendente'
}

function toolStatus(result: ToolResult | undefined): StepStatus {
  if (!result) return 'pending'
  const s = result.meta.toolStatus
  return s === 'error' || s === 'denied' || s === 'cancelled' ? s : 'ok'
}

/**
 * Passo de uma tool no trilho: cabeçalho de 28 px sem chevron (bolinha + ícone; o hover indica que
 * abre) e o estado na bolinha (`ok` success, erro/negada danger). À direita só o que não é ok/erro
 * (negada, interrompida). Aberto: só argumentos e resultado.
 */
function ToolStep({ call, result }: { call: ToolCall; result: ToolResult | undefined }) {
  const [open, setOpen] = useState(false)
  const name = call.function?.name ?? 'ferramenta'
  const args = call.function?.arguments ?? ''
  const status = toolStatus(result)
  const Icon = TOOL_ICONS[name] ?? Wrench
  const sum = argSummary(args)
  return (
    <div className="chat-step" data-step-status={status}>
      <button
        type="button"
        className="step-head"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <Icon className="step-icon" aria-hidden />
        <span className="step-name">{name}</span>
        {sum ? (
          <span className={cx('step-sum', MONO_SUMMARY.has(name) && 'font-mono text-[12px]')}>
            {sum}
          </span>
        ) : (
          <span className="flex-1" />
        )}
        {(status === 'denied' || status === 'cancelled') && (
          <span
            className={cx(
              'inline-flex shrink-0 items-center gap-1 text-[12px]',
              status === 'denied' ? 'text-danger' : 'text-subtle'
            )}
          >
            <Ban className="size-3" aria-hidden />
            {STATUS_LABEL[status]}
          </span>
        )}
      </button>
      <span role="img" aria-label={STATUS_LABEL[status]} data-status={status} className="step-dot">
        <span className="rail-dot" aria-hidden />
      </span>
      {open && (
        <div className="step-body">
          <Section label="Argumentos" text={prettyArgs(args)} />
          {result ? (
            <Section label="Resultado" text={result.text || '(vazio)'} copy={!!result.text} />
          ) : (
            <div className="min-w-0">
              <div className="step-label mb-1">Resultado</div>
              <p className="text-[13px] text-subtle">Sem resultado registrado.</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Raciocínio da chamada: cabeçalho na linha de 28 px ("Raciocínio · 12 s · 1,2 mil tokens"). */
function Reasoning({
  text,
  durationMs,
  tokens
}: {
  text: string
  durationMs?: number
  tokens?: number
}) {
  const [open, setOpen] = useState(false)
  const details: string[] = []
  if (durationMs != null && durationMs > 0)
    details.push(durationMs < 1000 ? '<1 s' : formatCallDuration(durationMs))
  if (tokens != null && tokens > 0)
    details.push(`${formatCount(tokens)} ${tokens === 1 ? 'token' : 'tokens'}`)
  const label = (
    <span>
      Raciocínio
      {details.map((d) => (
        <span key={d} className="text-faint tabular-nums">
          {' · '}
          {d}
        </span>
      ))}
    </span>
  )
  // sem texto (o provedor omite o raciocínio): só o cabeçalho com o tempo
  if (!text)
    return (
      <div
        className="inline-flex h-7 items-center gap-1.5 px-2 text-[13px] text-subtle"
        title="O modelo raciocinou sem devolver o texto do raciocínio (só o tempo aparece aqui)."
      >
        <Brain className="size-3.5" aria-hidden />
        {label}
      </div>
    )
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-md px-2 text-[13px] text-subtle hover:bg-hover hover:text-fg"
      >
        <Brain className="size-3.5 shrink-0" aria-hidden />
        {label}
      </button>
      {open && (
        <div className="mt-0.5 mb-1.5 animate-fade-in pl-2 text-[13px] leading-relaxed whitespace-pre-wrap text-subtle [overflow-wrap:anywhere]">
          {text}
        </div>
      )}
    </div>
  )
}

// ---------- mensagens ----------

function Attachments({ names }: { names: string[] }) {
  if (!names.length) return null
  return (
    <div className="mt-1.5 mb-0.5 flex flex-wrap gap-1.5">
      {names.map((n, i) => (
        <span
          key={i}
          className="inline-flex items-center gap-1 rounded-full bg-hover px-2 py-0.5 text-[12px] text-muted"
          title="Anexos ficam no app (o site não baixa anexos)"
        >
          <Paperclip className="size-3" /> {n}
        </span>
      ))}
    </div>
  )
}

/** Ícone de voz no rodapé: microfone (fala do usuário / ditado) ou alto-falante (resposta falada). */
function VoiceMark({ role, voice }: { role: string; voice: VoiceMessageMeta | null }) {
  const title = voiceMessageTitle(role, voice)
  if (!title) return null
  const Icon = voice?.source === 'call' && role === 'assistant' ? Volume2 : Mic
  return (
    <span
      role="img"
      title={title}
      aria-label={title}
      data-testid="voice-mark"
      className="inline-flex shrink-0 text-faint"
    >
      <Icon className="size-3.5" />
    </span>
  )
}

/** Marcador de início/fim da chamada de voz (`meta.kind: 'voice-call'`): marcador de sistema. */
function CallMarker({ meta, content }: { meta: MessagePlain['meta']; content: string }) {
  const mark = readVoiceCallMark(meta.voiceCall)
  const label = callMarkLabel(mark, content)
  const Icon = mark?.phase === 'end' ? PhoneOff : Phone
  return (
    <div data-testid="voice-call-marker" title={callMarkTooltip(mark)} className="chat-marker">
      {/* ícone no fluxo do texto: numa linha estreita ele acompanha a 1ª linha */}
      <span className="[overflow-wrap:anywhere]">
        <Icon className="mr-1.5 inline size-3.5 align-[-2.5px]" aria-hidden />
        {label}
      </span>
    </div>
  )
}

/** Controles de versão (‹ i/n ›) de um caminho: irmãos de cada mensagem e troca. */
export interface BranchControls {
  info: (id: string) => SiblingInfo | null
  onSelect: (parentKey: string, childId: string) => void
}

/** Seletor de versão — sempre visível (sinaliza que existem outras versões); ←/→ quando focado. */
function BranchSwitcher({
  info,
  onSelect
}: {
  info: SiblingInfo
  onSelect: BranchControls['onSelect']
}) {
  const go = (id: string | null) => {
    if (id) onSelect(info.parentKey, id)
  }
  const btn =
    'grid size-6 place-items-center rounded-md text-subtle hover:bg-hover hover:text-fg disabled:pointer-events-none disabled:opacity-35'
  return (
    <div
      role="group"
      tabIndex={0}
      aria-label={`Versão ${info.index + 1} de ${info.count}`}
      data-testid="branch-switcher"
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault()
          go(info.prevId)
        } else if (e.key === 'ArrowRight') {
          e.preventDefault()
          go(info.nextId)
        }
      }}
      className="inline-flex shrink-0 items-center rounded-md text-[12px] text-subtle select-none"
    >
      <button
        type="button"
        className={btn}
        title="Versão anterior"
        aria-label="Versão anterior"
        disabled={!info.prevId}
        onClick={() => go(info.prevId)}
      >
        <ChevronLeft className="size-3.5" />
      </button>
      <span className="min-w-[2rem] text-center tabular-nums">
        {info.index + 1}/{info.count}
      </span>
      <button
        type="button"
        className={btn}
        title="Próxima versão"
        aria-label="Próxima versão"
        disabled={!info.nextId}
        onClick={() => go(info.nextId)}
      >
        <ChevronRight className="size-3.5" />
      </button>
    </div>
  )
}

// ---------- trilho do agente ----------

/** Resposta do assistente desenhada como chamada (bolinhas, faixa e rodapé do trilho). */
function isRailCall(meta: MessageMeta): boolean {
  if (isVoiceCallMarker(meta)) return false
  return meta.kind !== 'compaction' && meta.kind !== 'error' && meta.kind !== 'memory-extraction'
}

type AssistantMessage = Extract<MessagePlain['message'], { role: 'assistant' }>

/** A sequência de blocos de uma resposta (a mesma ordem em que ela é desenhada). */
function assistantBlocks(m: AssistantMessage, meta: MessageMeta): BlockKind[] {
  const out: BlockKind[] = []
  if (m.reasoning || (num(meta.reasoningMs) ?? 0) > 0) out.push('reasoning')
  // o marcador da interrupção (§4.3.8): o `content` é o aviso que vai ao modelo — na tela, só a marca
  if (m.content && meta.kind !== 'interrupt-notice') out.push('text')
  else if (meta.interrupted) out.push('text')
  for (let i = 0; i < (m.tool_calls?.length ?? 0); i++) out.push('tool')
  return out
}

/**
 * Um bloco da chamada: na coluna do texto, com a bolinha e a linha na coluna do trilho à esquerda
 * (a bolinha de uma tool vem do próprio passo, que sabe o estado).
 */
function RailItem({
  kind,
  line,
  children
}: {
  kind: BlockKind
  line: BlockLine
  children: ReactNode
}) {
  return (
    <div
      className="ri"
      data-kind={kind}
      data-dot={line.dot || undefined}
      data-hollow={line.hollow || undefined}
      data-up={line.up || undefined}
      data-down={line.down || undefined}
    >
      {line.dot && kind !== 'tool' && (
        <span className={cx('rail-dot', line.hollow && 'rail-dot-hollow')} aria-hidden />
      )}
      {children}
    </div>
  )
}

/**
 * Informações de uma chamada, no fim dela: `gap` = faixa entre ela e a próxima do trecho (tracejada
 * quando a linha passa; com mouse, as informações aparecem no hover dela); senão o rodapé do fim (no
 * hover da resposta inteira). A hora fica sempre à vista, à direita.
 */
function CallFoot({
  plain,
  gap,
  dashed,
  switcher
}: {
  plain: MessagePlain
  gap: boolean
  dashed: boolean
  switcher: ReactNode
}) {
  const meta = plain.meta ?? {}
  return (
    <div
      data-testid={gap ? 'call-gap' : 'call-foot'}
      data-dashed={dashed || undefined}
      className={cx('ri', gap ? 'ri-gap meta-host' : 'ri-foot')}
    >
      <div className="flex min-h-6 min-w-0 items-center gap-3">
        {switcher}
        <CallInfo meta={meta} />
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          <VoiceMark role="assistant" voice={readVoiceMeta(meta.voice)} />
          <MsgTime ts={plain.createdAt} />
        </span>
      </div>
    </div>
  )
}

/** Uma resposta do agente = uma chamada ao modelo: raciocínio · texto · tools, no trilho. */
function AssistantCall({
  plain,
  m,
  rail,
  results,
  switcher
}: {
  plain: MessagePlain
  m: AssistantMessage
  rail: CallRail
  results: Map<string, ToolResult>
  switcher: ReactNode
}) {
  const meta = plain.meta ?? {}
  const kinds = assistantBlocks(m, meta)
  const { lines, dashed } = callLines(kinds, rail)
  const callVoice = readVoiceMeta(meta.voice)?.source === 'call'
  const calls = m.tool_calls ?? []
  let tool = 0
  const items = kinds.map((kind) => {
    if (kind === 'reasoning')
      return {
        key: 'reasoning',
        el: (
          <Reasoning
            text={m.reasoning ?? ''}
            durationMs={num(meta.reasoningMs)}
            tokens={readUsage(meta)?.reasoning}
          />
        )
      }
    if (kind === 'text') {
      const marker = isInterruptMarker(plain)
      const text = marker ? '' : (m.content ?? '')
      return {
        key: 'text',
        el: (
          <div className="py-1.5">
            {text &&
              (callVoice ? (
                <div className="italic">
                  <Markdown text={text} />
                </div>
              ) : (
                <Markdown text={text} />
              ))}
            {meta.interrupted && (
              <span
                data-testid="interrupted-mark"
                className={cx(
                  'inline-flex h-6 items-center gap-1 rounded-full bg-hover px-2.5 text-[12px] text-subtle',
                  text && 'mt-1.5'
                )}
                title="O modelo recebe “[Interrompido manualmente pelo usuário]” no começo da mensagem seguinte."
              >
                <X className="size-3" aria-hidden />
                Interrompida pelo usuário
              </span>
            )}
          </div>
        )
      }
    }
    const c = calls[tool++]
    return { key: c.id || `tool-${tool}`, el: <ToolStep call={c} result={results.get(c.id)} /> }
  })
  const gap = rail.after === 'gap'
  return (
    // faixa entre chamadas: o hover das informações é só nela; no fim do trecho, a resposta inteira.
    // 1º bloco com bolinha e sem linha chegando: 6 px em cima
    <div className={cx(!gap && 'meta-host', lines[0]?.dot && !lines[0].up && 'pt-1.5')}>
      {items.map((it, i) => (
        <RailItem key={it.key} kind={kinds[i]} line={lines[i]}>
          {it.el}
        </RailItem>
      ))}
      <CallFoot plain={plain} gap={gap} dashed={dashed} switcher={switcher} />
    </div>
  )
}

/** "Agora: <modelo> · <provedor>" antes da resposta em que o modelo ou o provedor mudou (§4.3.8). */
function ModelSwitch({ meta }: { meta: MessageMeta }) {
  const model = typeof meta.model === 'string' ? meta.model : ''
  return (
    <div data-testid="model-switch" className="day-sep gap-1.5" title={model}>
      <ArrowRightLeft className="size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 truncate">
        Agora: <span className="font-medium text-muted">{modelLabel(model, meta.modelName)}</span>
        {meta.providerName ? ` · ${meta.providerName}` : ''}
      </span>
    </div>
  )
}

/**
 * `messages` = o caminho a mostrar (já resolvido). Com `branches`, as mensagens cuja mãe tem mais de um
 * filho ganham o seletor de versão: sob o balão do usuário, na faixa/rodapé da resposta que diverge, e
 * numa linha acima das outras (erro, sintética…).
 */
export function MessageList({
  messages,
  branches
}: {
  messages: Entry<MessagePlain>[]
  branches?: BranchControls
}) {
  // "Hoje"/"Ontem" dos separadores de dia: o agora de quando a lista montou
  const [now] = useState(Date.now)
  // resultados de tools vão dentro do passo da chamada correspondente
  const results = new Map<string, ToolResult>()
  const consumed = new Set<string>()
  const callIds = new Set<string>()
  for (const { plain } of messages) {
    const m = plain.message
    if (m?.role === 'assistant') for (const c of m.tool_calls ?? []) callIds.add(c.id)
  }
  for (const { plain, change } of messages) {
    const m = plain.message
    if (m?.role === 'tool' && callIds.has(m.tool_call_id)) {
      results.set(m.tool_call_id, { text: partsText(m.content).text, meta: plain.meta ?? {} })
      consumed.add(change.id)
    }
  }

  // o que aparece, na ordem: separador de dia, mensagem (com o seletor de versão, se houver)
  type Row =
    | { kind: 'day'; key: string; ts: number }
    | { kind: 'switch'; key: string; meta: MessageMeta }
    | { kind: 'msg'; entry: Entry<MessagePlain>; sib: SiblingInfo | null }
  // troca de modelo/provedor (1.21.0): o separador fecha o trecho do trilho como o de dia
  const switches = modelSwitchIds(messages.map((e) => ({ id: e.change.id, plain: e.plain })))
  const rows: Row[] = []
  const isCall = ({ plain, change }: Entry<MessagePlain>) =>
    !consumed.has(change.id) && plain.message.role === 'assistant' && isRailCall(plain.meta ?? {})
  let lastDay = ''
  // a linha anterior é uma chamada com tools: o trecho segue e o separador de dia espera o fim dele
  // (no meio, cortaria o trilho)
  let inRun = false
  for (const entry of messages) {
    const { plain, change } = entry
    const info = branches?.info(change.id)
    const sib = branches && info && info.count > 1 ? info : null
    if ((consumed.has(change.id) && !sib) || !plain.message) continue
    const ts = plain.createdAt
    const call = isCall(entry)
    if (Number.isFinite(ts) && dayKey(ts) !== lastDay && !(call && inRun)) {
      lastDay = dayKey(ts)
      rows.push({ kind: 'day', key: `day:${lastDay}`, ts })
    }
    if (switches.has(change.id))
      rows.push({ kind: 'switch', key: `switch:${change.id}`, meta: plain.meta ?? {} })
    rows.push({ kind: 'msg', entry, sib })
    const m = plain.message
    inRun = call && m.role === 'assistant' && !!m.tool_calls?.length
  }

  // Trilho do agente: cada linha que aparece é uma chamada ou fecha o trecho (o site não tem
  // rascunho nem sessão rodando: `pending = false`).
  const entries: RailEntry[] = rows.map((r) => {
    if (r.kind === 'day' || r.kind === 'switch') return { id: r.key, blocks: null, tools: false }
    const { plain, change } = r.entry
    const m = plain.message
    if (!isCall(r.entry) || m.role !== 'assistant')
      return { id: change.id, blocks: null, tools: false }
    return {
      id: change.id,
      blocks: assistantBlocks(m, plain.meta ?? {}),
      tools: !!m.tool_calls?.length
    }
  })
  const plan = planRail(entries, false)

  return (
    <div className="flex min-w-0 flex-col">
      {rows.map((row) => {
        if (row.kind === 'day')
          return (
            <div key={row.key} className="day-sep" title={formatDateTime(row.ts)}>
              {dayLabel(row.ts, now)}
            </div>
          )
        if (row.kind === 'switch') return <ModelSwitch key={row.key} meta={row.meta} />
        const { plain, change } = row.entry
        const sib = row.sib
        const switcher =
          branches && sib ? <BranchSwitcher info={sib} onSelect={branches.onSelect} /> : null
        // na bifurcação a chave é a da mãe: trocar de versão reaproveita o elemento (o foco do
        // seletor continua nele, então ←/→ seguem funcionando)
        const key = sib ? `fork:${sib.parentKey}` : change.id
        const m = plain.message
        const meta = plain.meta ?? {}
        const withSwitcherAbove = (node: ReactNode, className?: string) => (
          <div key={key} className={cx(switcher && 'space-y-1.5', className)}>
            {switcher && <div className="flex">{switcher}</div>}
            {node}
          </div>
        )
        if (consumed.has(change.id)) return withSwitcherAbove(null, 'py-1')
        if (isVoiceCallMarker(meta))
          return withSwitcherAbove(
            <CallMarker
              meta={meta}
              content={partsText((m as { content?: string | ContentPart[] | null }).content).text}
            />
          )
        const voice = readVoiceMeta(meta.voice)
        const callVoice = voice?.source === 'call'
        if (meta.kind === 'compaction')
          return withSwitcherAbove(
            <Step icon={Scissors} title="Conversa compactada" meta="resumo">
              <Markdown text={partsText(m.content as string | ContentPart[]).text} />
            </Step>,
            'py-1.5'
          )
        if (meta.kind === 'error')
          return withSwitcherAbove(
            <>
              <div className="alert alert-danger">
                <CircleAlert aria-hidden />
                <div className="min-w-0 flex-1 font-mono text-[12px] leading-relaxed break-words whitespace-pre-wrap text-danger">
                  {partsText((m as { content: string | ContentPart[] }).content).text || 'Erro'}
                </div>
              </div>
              <div className="mt-1 flex min-h-6 items-center justify-end">
                <MsgTime ts={plain.createdAt} />
              </div>
            </>,
            'py-1'
          )
        if (m.role === 'system')
          return withSwitcherAbove(
            <Step icon={Terminal} title="Prompt de sistema">
              <StepBlock text={partsText(m.content).text} />
            </Step>,
            'py-1.5'
          )
        if (m.role === 'user') {
          const { text, attachments } = partsText(m.content)
          return (
            <div key={key} className="flex flex-col items-end gap-1 py-1.5">
              <div
                className={meta.synthetic ? 'synthetic-bubble' : 'user-bubble'}
                title={formatDateTime(plain.createdAt)}
              >
                <p className={cx('whitespace-pre-wrap', callVoice && 'italic')}>{text}</p>
                <Attachments names={attachments} />
              </div>
              <div className="flex min-h-6 items-center justify-end gap-1.5 pr-1">
                {switcher}
                <VoiceMark role="user" voice={voice} />
                <MsgTime ts={plain.createdAt} />
              </div>
            </div>
          )
        }
        if (m.role === 'assistant')
          return (
            <AssistantCall
              key={key}
              plain={plain}
              m={m}
              rail={plan.get(change.id) ?? SOLO_RAIL}
              results={results}
              switcher={switcher}
            />
          )
        // tool sem chamada correspondente
        return withSwitcherAbove(
          <Step icon={Wrench} title="Resultado de ferramenta">
            <StepBlock text={partsText(m.content).text} />
          </Step>,
          'py-1.5'
        )
      })}
    </div>
  )
}
