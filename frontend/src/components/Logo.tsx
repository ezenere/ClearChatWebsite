// Ícone do app: a mesma arte do ClearChat desktop ("vidro" menta sobre uma faixa diagonal de luz,
// balão branco por cima — ClearChatDesktop/src/renderer/public/favicon.svg, gerado por
// scripts/icons/make-svg.py). Copiado para public/icon.svg; a sombra leve separa o vidro claro do
// fundo no tema claro.
import { cx } from './ui'

export function AppIcon({ className }: { className?: string }) {
  return (
    <img
      src="./icon.svg"
      alt=""
      aria-hidden
      draggable={false}
      width={32}
      height={32}
      className={cx(
        'size-8 shrink-0 drop-shadow-[0_1px_2px_rgb(0_0_0/0.22)] select-none',
        className
      )}
    />
  )
}

export function Wordmark({ name = 'ClearChat', className }: { name?: string; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-2.5', className)}>
      <AppIcon className="size-7" />
      <span className="text-[16px] font-semibold tracking-[-0.01em] text-fg">{name}</span>
    </span>
  )
}
