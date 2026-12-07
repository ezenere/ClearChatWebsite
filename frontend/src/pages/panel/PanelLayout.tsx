// Painel (tudo decifrado no navegador), no shell do app: a barra lateral fica na moldura e o conteúdo
// numa folha arredondada à direita (com rolagem própria) a partir de lg; no celular, barra no topo e
// gaveta à direita.
import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import {
  Download,
  Lock,
  LogOut,
  Menu,
  MessagesSquare,
  MonitorSmartphone,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  UserRound,
  X
} from 'lucide-react'
import { Wordmark } from '../../components/Logo'
import { IconButton, cx } from '../../components/ui'
import { useSession } from '../../state/session'

const NAV = [
  { to: '/app', label: 'Conversas', icon: MessagesSquare, end: true },
  { to: '/app/providers', label: 'Provedores', icon: Sparkles },
  { to: '/app/search', label: 'Pesquisa na web', icon: Search },
  { to: '/app/devices', label: 'Dispositivos', icon: MonitorSmartphone },
  { to: '/app/security', label: 'Segurança', icon: ShieldCheck },
  { to: '/app/account', label: 'Conta', icon: UserRound },
  { to: '/app/instance', label: 'Instância', icon: Server }
]

function liveLabel(s: string, stopCode: number | null): { label: string; title: string } {
  switch (s) {
    case 'online':
      return { label: 'Ao vivo', title: 'Recebendo atualizações ao vivo' }
    case 'offline':
      return {
        label: 'Reconectando',
        title: 'Sem conexão ao vivo com o servidor; tentando de novo automaticamente…'
      }
    case 'stopped':
      if (stopCode === 4409)
        return {
          label: 'Em outra aba',
          title:
            'As atualizações ao vivo foram assumidas por outra aba. Clique para trazê-las para cá.'
        }
      if (stopCode === 4001)
        return {
          label: 'Desatualizado',
          title: 'Versão do site incompatível. Recarregue a página.'
        }
      return {
        label: 'Desconectado',
        title: 'Atualizações ao vivo paradas. Clique para reconectar.'
      }
    default:
      return { label: 'Conectando', title: 'Conectando ao servidor…' }
  }
}

function LiveDot() {
  const s = useSession((st) => st.socket)
  const stopCode = useSession((st) => st.socketStopCode)
  const reconnect = useSession((st) => st.reconnectSocket)
  const online = s === 'online'
  const stopped = s === 'stopped'
  const { label, title } = liveLabel(s, stopCode)
  const content = (
    <>
      <span
        className={cx(
          'size-1.5 rounded-full',
          online ? 'bg-success' : stopped ? 'bg-faint' : 'animate-pulse-soft bg-warning'
        )}
      />
      {label}
    </>
  )
  const cls = 'inline-flex shrink-0 items-center gap-1.5 text-[12px] text-subtle'
  if (stopped && stopCode !== 4001)
    return (
      <button
        type="button"
        className={cx(cls, 'rounded hover:text-fg')}
        title={title}
        data-testid="live-status"
        data-status={s}
        onClick={reconnect}
      >
        {content}
      </button>
    )
  return (
    <span className={cls} title={title} data-testid="live-status" data-status={s} role="status">
      {content}
    </span>
  )
}

// Baixar o app: leva à seção de download da página inicial; sem página inicial (instância com
// `landing` desligado), abre direto a página de versões.
function DownloadAppButton({ onNavigate }: { onNavigate?: () => void }) {
  const info = useSession((s) => s.info)
  const className =
    'press mx-3 flex h-8 items-center justify-center gap-2 rounded-full bg-surface text-[13px] font-medium text-fg hover:bg-active'
  const content = (
    <>
      <Download className="size-3.5 text-subtle" /> Baixar o app
    </>
  )
  if (info?.features.landing)
    return (
      <Link to={{ pathname: '/', hash: '#download' }} onClick={onNavigate} className={className}>
        {content}
      </Link>
    )
  if (!info?.links.download) return null
  return (
    <a href={info.links.download} target="_blank" rel="noopener" className={className}>
      {content}
    </a>
  )
}

function initials(name?: string): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return '?'
  return ((parts[0][0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : ''))
    .toUpperCase()
    .slice(0, 2)
}

function Sidebar({ onNavigate, onClose }: { onNavigate?: () => void; onClose?: () => void }) {
  const { user, info, lock, logout } = useSession()
  const navigate = useNavigate()
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <Link to="/app" onClick={onNavigate} className="rounded-lg">
          <Wordmark name={info?.name ?? 'ClearChat'} />
        </Link>
        {onClose ? (
          <IconButton label="Fechar menu" onClick={onClose} className="-mr-1">
            <X />
          </IconButton>
        ) : (
          <LiveDot />
        )}
      </div>
      <nav className="flex-1 space-y-px overflow-y-auto px-2 pt-1" aria-label="Painel">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cx(
                'flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[14px]',
                isActive ? 'bg-surface text-fg' : 'text-muted hover:bg-hover hover:text-fg'
              )
            }
          >
            {({ isActive }) => (
              <>
                <n.icon
                  className={cx('size-4 shrink-0', isActive ? 'text-fg' : 'text-subtle')}
                  strokeWidth={1.75}
                />
                {n.label}
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <DownloadAppButton onNavigate={onNavigate} />
      <div className="mt-2 flex items-center gap-2.5 px-3 pt-1 pb-3">
        <span
          aria-hidden
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-[12px] font-semibold text-accent-strong"
        >
          {initials(user?.name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium" title={user?.name}>
            {user?.name}
          </p>
          <p className="truncate text-[12px] text-subtle" title={user?.email}>
            {user?.email}
          </p>
        </div>
        <IconButton
          label="Bloquear"
          size="sm"
          onClick={() => {
            lock('manual')
            navigate('/unlock')
          }}
        >
          <Lock />
        </IconButton>
        <IconButton
          label="Sair"
          size="sm"
          className="-mr-1"
          onClick={() => void logout().then(() => navigate('/login'))}
        >
          <LogOut />
        </IconButton>
      </div>
    </div>
  )
}

export default function PanelLayout() {
  const [open, setOpen] = useState(false)
  const info = useSession((s) => s.info)
  const { pathname } = useLocation()
  useEffect(() => {
    document.title = `Painel · ${info?.name ?? 'ClearChat'}`
    return () => {
      document.title = info?.name ?? 'ClearChat'
    }
  }, [info?.name])
  // trocar de página volta a folha ao topo (a rolagem é dela, não da janela)
  useEffect(() => {
    document.getElementById('painel')?.scrollTo({ top: 0 })
  }, [pathname])
  return (
    <div className="min-h-dvh bg-bg lg:flex lg:h-dvh lg:overflow-hidden lg:bg-frame">
      <aside className="hidden w-[248px] shrink-0 lg:block">
        <Sidebar />
      </aside>
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-bg/85 px-4 backdrop-blur-xl lg:hidden">
        <Link to="/app" className="rounded-lg">
          <Wordmark name={info?.name ?? 'ClearChat'} />
        </Link>
        <div className="flex items-center gap-2">
          <LiveDot />
          <IconButton label="Abrir menu" onClick={() => setOpen(true)} className="-mr-1.5">
            <Menu />
          </IconButton>
        </div>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 animate-fade-in bg-overlay backdrop-blur-[4px]"
            onClick={() => setOpen(false)}
          />
          <div className="absolute inset-y-0 right-0 w-[min(20rem,86vw)] animate-drawer-in bg-frame pb-[env(safe-area-inset-bottom)] shadow-modal">
            <Sidebar onNavigate={() => setOpen(false)} onClose={() => setOpen(false)} />
          </div>
        </div>
      )}
      <main
        id="painel"
        className="min-w-0 flex-1 lg:my-2 lg:mr-2 lg:overflow-y-auto lg:rounded-card lg:border lg:border-border lg:bg-bg"
      >
        <div className="mx-auto w-full max-w-[880px] px-4 pt-6 pb-16 sm:px-8 sm:pt-10">
          <Outlet />
        </div>
      </main>
    </div>
  )
}

export function PageHeader({
  title,
  description,
  actions
}: {
  title: string
  description?: ReactNode
  actions?: ReactNode
}) {
  return (
    // ações na linha do título (também no celular); a descrição ocupa a largura toda embaixo
    <div className="mb-6 sm:mb-8">
      <div className="flex min-h-9 items-center justify-between gap-4">
        <h1 className="min-w-0 text-[22px] font-semibold tracking-[-0.02em]">{title}</h1>
        {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
      </div>
      {description && (
        <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-subtle">{description}</p>
      )}
    </div>
  )
}
