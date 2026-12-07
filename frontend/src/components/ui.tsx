// Componentes básicos no design system do app (ClearChatDesktop/DESIGN.md §5): hierarquia por
// superfície, bordas quase sumindo, controles de raio 8, cor do tema só para estado e ação primária.
import {
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState
} from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  Info,
  Loader2,
  Search,
  X,
  XCircle
} from 'lucide-react'

export const cx = (...c: (string | false | null | undefined)[]): string =>
  c.filter(Boolean).join(' ')

type Variant = 'primary' | 'action' | 'secondary' | 'ghost' | 'danger' | 'danger-soft'

const VARIANT: Record<Variant, string> = {
  // cor do tema: a ação principal de um formulário/diálogo
  primary: 'bg-accent text-on-accent hover:bg-accent-hover',
  // neutra de alto contraste: baixar, "novo"
  action: 'bg-action text-on-action hover:bg-action-hover',
  secondary: 'bg-hover text-fg hover:bg-active',
  ghost: 'text-muted hover:bg-hover hover:text-fg',
  // destrutivo: fundo suave do tom (nunca bloco vermelho cheio)
  danger: 'bg-danger/15 text-danger hover:bg-danger/20',
  'danger-soft': 'text-danger hover:bg-danger/10'
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: 'sm' | 'md' | 'lg'
  /** pílula (CTAs da página inicial) em vez do raio 8 */
  pill?: boolean
  loading?: boolean
  icon?: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    pill,
    loading,
    icon,
    className,
    children,
    disabled,
    ...rest
  },
  ref
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cx(
        'press inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap select-none disabled:cursor-not-allowed disabled:opacity-[0.42]',
        pill ? 'rounded-full' : 'rounded-lg',
        size === 'sm' && 'h-8 px-3 text-[13px] [&_svg]:size-3.5',
        size === 'md' && 'h-9 px-3.5 text-[13.5px] [&_svg]:size-4',
        size === 'lg' && 'h-11 px-5 text-[14.5px] [&_svg]:size-4',
        VARIANT[variant],
        className
      )}
      {...rest}
    >
      {loading ? <Loader2 className="animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
})

/** Botão só de ícone: 28/32/36 px, raio 8, `subtle` → hover `fg` sobre `hover`. */
export const IconButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & {
    label: string
    size?: 'sm' | 'md' | 'lg'
    tone?: 'danger'
  }
>(function IconButton({ label, size = 'md', tone, className, children, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'press inline-flex shrink-0 items-center justify-center rounded-lg text-subtle disabled:opacity-[0.42]',
        size === 'sm' && 'size-7 [&_svg]:size-3.5',
        size === 'md' && 'size-8 [&_svg]:size-4',
        size === 'lg' && 'size-9 [&_svg]:size-4',
        tone === 'danger'
          ? 'hover:bg-danger/10 hover:text-danger'
          : 'hover:bg-hover hover:text-fg aria-expanded:bg-active aria-expanded:text-fg',
        className
      )}
      {...rest}
    >
      {children}
    </button>
  )
})

export function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-2 text-subtle', className)} role="status">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      {label && <span className="text-[13px]">{label}</span>}
    </span>
  )
}

export function FullPageSpinner({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Spinner label={label} />
    </div>
  )
}

interface FieldProps {
  label: ReactNode
  hint?: ReactNode
  error?: ReactNode
  children: (id: string) => ReactNode
  className?: string
  right?: ReactNode
}

export function Field({ label, hint, error, children, className, right }: FieldProps) {
  const id = useId()
  return (
    <div className={cx('space-y-1.5', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[13px] font-medium text-muted">
          {label}
        </label>
        {right}
      </div>
      {children(id)}
      {error ? (
        <p className="text-[12.5px] text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[12.5px] leading-relaxed text-subtle">{hint}</p>
      ) : null}
    </div>
  )
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...rest }, ref) {
    return <input ref={ref} className={cx('field', className)} {...rest} />
  }
)

export const PasswordInput = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { revealLabel?: string }
>(function PasswordInput({ className, revealLabel = 'Mostrar', ...rest }, ref) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input
        ref={ref}
        type={show ? 'text' : 'password'}
        className={cx('field pr-10', className)}
        {...rest}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-lg text-subtle hover:text-fg"
        aria-label={show ? 'Ocultar' : revealLabel}
        title={show ? 'Ocultar' : revealLabel}
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  )
})

/** Título de seção de página (15 px 600) + descrição (13 px `subtle`) + ações à direita. */
function SectionHead({
  title,
  description,
  actions
}: {
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
}) {
  if (!title && !description && !actions) return null
  return (
    <header className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        {title && <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-fg">{title}</h2>}
        {description && (
          <p className="mt-0.5 text-[13px] leading-relaxed text-subtle">{description}</p>
        )}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
    </header>
  )
}

/**
 * Seção de página: cabeçalho fora da caixa e o conteúdo num card agrupado (borda fina, raio 14, sem
 * fundo). `flush` tira o padding — para listas de linhas (`Row`).
 */
export function Card({
  children,
  className,
  title,
  description,
  actions,
  flush
}: {
  children?: ReactNode
  className?: string
  title?: ReactNode
  description?: ReactNode
  actions?: ReactNode
  flush?: boolean
}) {
  return (
    <section className={className}>
      <SectionHead title={title} description={description} actions={actions} />
      {children !== undefined && (
        <div className={cx('group-card', !flush && 'p-4 sm:p-5')}>{children}</div>
      )}
    </section>
  )
}

/** Linha de card agrupado: título 14, descrição 13 `subtle`, controle à direita. */
export function Row({
  title,
  description,
  icon,
  children,
  className
}: {
  title: ReactNode
  description?: ReactNode
  icon?: ReactNode
  children?: ReactNode
  className?: string
}) {
  return (
    <div className={cx('group-row', className)}>
      {icon && <span className="icon-tile">{icon}</span>}
      <div className="min-w-0 flex-1">
        <div className="text-[14px] text-fg">{title}</div>
        {description && (
          <div className="mt-0.5 text-[13px] leading-snug text-subtle">{description}</div>
        )}
      </div>
      {children !== undefined && (
        <div className="flex shrink-0 items-center gap-1.5">{children}</div>
      )}
    </div>
  )
}

const ALERT = {
  info: { cls: 'alert-accent', Icon: Info },
  warning: { cls: 'alert-warning', Icon: AlertTriangle },
  danger: { cls: 'alert-danger', Icon: XCircle },
  success: { cls: 'alert-success', Icon: CheckCircle2 }
}

export function Alert({
  tone = 'info',
  title,
  children,
  className
}: {
  tone?: keyof typeof ALERT
  title?: ReactNode
  children?: ReactNode
  className?: string
}) {
  const a = ALERT[tone]
  return (
    <div className={cx('alert', a.cls, className)} role={tone === 'danger' ? 'alert' : undefined}>
      <a.Icon aria-hidden />
      <div className="min-w-0 space-y-0.5">
        {title && <p className="font-medium text-fg">{title}</p>}
        {children && <div className={title ? 'text-muted' : undefined}>{children}</div>}
      </div>
    </div>
  )
}

/** Selo (chip): pílula com o fundo suave do tom, sem borda. */
/**
 * Estado de um chat (= apps): em execução = verde com um halo pulsando; pedindo algo = amarela fixa;
 * parado = nada. Sem animação com "reduzir movimento".
 */
export function StatusDot({
  activity,
  className
}: {
  activity: 'running' | 'waiting' | null
  className?: string
}) {
  if (!activity) return null
  const running = activity === 'running'
  return (
    <span
      role="img"
      aria-label={running ? 'Em execução' : 'Esperando você'}
      title={running ? 'Em execução' : 'Esperando você'}
      data-testid={`status-dot-${activity}`}
      className={cx('relative inline-flex size-2 shrink-0', className)}
    >
      {running && (
        <span
          aria-hidden
          className="absolute inset-0 rounded-full bg-success motion-safe:animate-halo motion-reduce:hidden"
        />
      )}
      <span
        aria-hidden
        className={cx('relative size-2 rounded-full', running ? 'bg-success' : 'bg-warning')}
      />
    </span>
  )
}

export function Badge({
  children,
  tone = 'neutral',
  className
}: {
  children: ReactNode
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'
  className?: string
}) {
  return (
    <span
      className={cx(
        'inline-flex h-5 items-center gap-1 rounded-full px-2 text-[11px] leading-none font-medium whitespace-nowrap',
        tone === 'neutral' && 'bg-hover text-muted',
        tone === 'accent' && 'bg-accent-soft text-accent-strong',
        tone === 'success' && 'bg-success/12 text-success',
        tone === 'warning' && 'bg-warning/15 text-warning',
        tone === 'danger' && 'bg-danger/15 text-danger',
        className
      )}
    >
      {children}
    </span>
  )
}

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  wide
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  wide?: boolean
}) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const first = panel.current?.querySelector<HTMLElement>(
      'input, textarea, select, button:not([data-close])'
    )
    first?.focus()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
      prev?.focus?.()
    }
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div
        className="absolute inset-0 animate-fade-in bg-overlay backdrop-blur-[4px]"
        onClick={onClose}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === 'string' ? title : undefined}
        className={cx(
          'relative max-h-[92dvh] w-full animate-sheet-in overflow-y-auto rounded-t-card bg-bg pb-[env(safe-area-inset-bottom)] shadow-modal sm:animate-modal-in sm:rounded-card sm:pb-0',
          wide ? 'sm:max-w-2xl' : 'sm:max-w-md'
        )}
      >
        <div className="flex items-center justify-between gap-4 px-5 pt-4 pb-1">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em]">{title}</h2>
          <IconButton data-close label="Fechar" size="sm" className="-mr-1.5" onClick={onClose}>
            <X />
          </IconButton>
        </div>
        <div className="px-5 pt-2 pb-5">{children}</div>
        {footer && (
          <div className="flex flex-col-reverse gap-2 border-t border-border px-5 py-3 sm:flex-row sm:justify-end">
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  children,
  confirmLabel = 'Confirmar',
  danger,
  busy
}: {
  open: boolean
  onClose: () => void
  onConfirm: () => void
  title: string
  children: ReactNode
  confirmLabel?: string
  danger?: boolean
  busy?: boolean
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={busy}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-[13.5px] leading-relaxed text-muted">{children}</div>
    </Modal>
  )
}

export function CopyButton({
  text,
  label = 'Copiar',
  className,
  size = 'sm',
  variant = 'secondary'
}: {
  text: string
  label?: string
  className?: string
  size?: 'sm' | 'md'
  variant?: Variant
}) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(false), 1600)
    return () => clearTimeout(t)
  }, [done])
  return (
    <Button
      type="button"
      size={size}
      variant={variant}
      className={className}
      icon={done ? <Check className="text-success" /> : <Copy />}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text)
          setDone(true)
        } catch {
          /* sem permissão de área de transferência */
        }
      }}
    >
      {done ? 'Copiado' : label}
    </Button>
  )
}

export function EmptyState({
  icon,
  title,
  children
}: {
  icon: ReactNode
  title: string
  children?: ReactNode
}) {
  return (
    <div className="group-card flex flex-col items-center justify-center px-6 py-12 text-center">
      <span className="icon-tile mb-3" data-size="lg">
        {icon}
      </span>
      <p className="text-[14px] font-medium">{title}</p>
      {children && <div className="mt-1 max-w-sm text-[13px] text-subtle">{children}</div>}
    </div>
  )
}

// ---------- painel e telas de entrada (listas, dados, busca, select, checkbox) ----------

/**
 * Linha de lista de entidades (DESIGN §7): tile 32 (`icon-tile`), título 14/500, descrição 13 `subtle`,
 * conteúdo extra abaixo e ações à direita (acima de um link que cubra a linha: `z-10`). `stack`: no
 * celular as ações descem para baixo do texto, alinhadas a ele.
 */
export function ListRow({
  icon,
  tile,
  title,
  description,
  children,
  actions,
  stack,
  as: Tag = 'div',
  className,
  ...rest
}: Omit<HTMLAttributes<HTMLElement>, 'title'> & {
  icon?: ReactNode
  /** tile próprio (ex.: com ponto de status) no lugar do `icon-tile` padrão */
  tile?: ReactNode
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  actions?: ReactNode
  stack?: boolean
  /** `li` dentro de `<ul className="group-card">` */
  as?: 'div' | 'li'
}) {
  const hasTile = !!(tile || icon)
  return (
    <Tag
      className={cx('group-row group', stack && 'max-sm:flex-wrap max-sm:gap-y-2.5', className)}
      {...rest}
    >
      {tile ?? (icon ? <span className="icon-tile">{icon}</span> : null)}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[14px] leading-5 font-medium text-fg">
          {title}
        </div>
        {description && (
          <div className="mt-0.5 text-[13px] leading-[18px] text-subtle">{description}</div>
        )}
        {children}
      </div>
      {actions && (
        <div
          className={cx(
            'relative z-10 flex shrink-0 items-center gap-1',
            stack && 'max-sm:basis-full',
            // alinhado à coluna do texto (tile 32 + vão 12)
            stack && hasTile && 'max-sm:pl-11'
          )}
        >
          {actions}
        </div>
      )}
    </Tag>
  )
}

/** Par rótulo/valor numa linha de card agrupado (dentro de um `<dl className="group-card">`). */
export function InfoRow({
  label,
  children,
  className
}: {
  label: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div
      className={cx(
        'group-row max-sm:flex-col max-sm:items-start max-sm:gap-0.5 max-sm:py-3',
        className
      )}
    >
      <dt className="shrink-0 text-[13.5px] text-subtle sm:w-44">{label}</dt>
      <dd className="min-w-0 flex-1 text-[14px] text-fg">{children}</dd>
    </div>
  )
}

/** Busca em pílula de 32 px (`bg-surface`), lupa à esquerda; foco = borda `subtle`. */
export const SearchInput = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { wrapperClassName?: string }
>(function SearchInput({ className, wrapperClassName, ...rest }, ref) {
  return (
    <div className={cx('relative', wrapperClassName)}>
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-subtle"
      />
      <input
        ref={ref}
        className={cx(
          'h-8 w-full rounded-full border border-transparent bg-surface pr-3 pl-8 text-[16px] text-fg outline-none placeholder:text-subtle focus:border-subtle sm:text-[13px]',
          className
        )}
        {...rest}
      />
    </div>
  )
})

/** Select nativo com o visual de campo: chevron 16 `subtle` à direita. */
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, children, ...rest }, ref) {
    return (
      <div className="relative">
        <select ref={ref} className={cx('field appearance-none pr-9', className)} {...rest}>
          {children}
        </select>
        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-subtle"
        />
      </div>
    )
  }
)

/**
 * Checkbox com o indicador do app (`.check-box`, 16 px, marcado = `accent` com ✓). O `<input>` nativo
 * fica por cima do indicador, invisível: clique, teclado e rótulo continuam os do navegador.
 */
export function Checkbox({
  checked,
  onChange,
  children,
  disabled,
  className
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
  disabled?: boolean
  className?: string
}) {
  return (
    <label
      className={cx(
        'flex cursor-pointer items-start gap-3 text-[14px] leading-5 text-fg',
        disabled && 'cursor-not-allowed opacity-60',
        className
      )}
    >
      <span className="relative mt-0.5 inline-flex shrink-0">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer absolute inset-0 m-0 size-4 cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
        <span
          aria-hidden
          className="check-box peer-focus-visible:outline-[1.5px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-subtle peer-focus-visible:outline-solid"
          data-checked={checked}
        >
          <Check />
        </span>
      </span>
      <span className="min-w-0">{children}</span>
    </label>
  )
}
