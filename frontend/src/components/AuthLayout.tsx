// Moldura das telas de autenticação: logo, cartão central, rodapé com a instância.
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { useSession } from '../state/session'
import { Wordmark } from './Logo'
import { cx } from './ui'

export function AuthLayout({
  title,
  subtitle,
  children,
  wide,
  step
}: {
  title: ReactNode
  subtitle?: ReactNode
  children: ReactNode
  wide?: boolean
  step?: { current: number; total: number; label?: string }
}) {
  const info = useSession((s) => s.info)
  return (
    <div className="flex min-h-dvh flex-col bg-frame">
      <header className="flex h-14 items-center px-4 sm:h-16 sm:px-6">
        <Link to="/" className="rounded-lg" aria-label="Início">
          <Wordmark name={info?.name ?? 'ClearChat'} />
        </Link>
      </header>
      <main className="flex flex-1 items-start justify-center px-3 pt-4 pb-10 sm:items-center sm:px-4 sm:pt-0">
        <div className={cx('w-full animate-modal-in', wide ? 'max-w-xl' : 'max-w-[440px]')}>
          {step && (
            <div className="mb-3 flex items-center gap-3 px-1">
              <div className="flex flex-1 gap-1">
                {Array.from({ length: step.total }, (_, i) => (
                  <div
                    key={i}
                    className={cx(
                      'h-1 flex-1 rounded-full',
                      i < step.current ? 'bg-accent' : 'bg-active'
                    )}
                  />
                ))}
              </div>
              <span className="text-[12px] text-subtle">
                {step.label ?? `Etapa ${step.current} de ${step.total}`}
              </span>
            </div>
          )}
          <div className="rounded-card border border-border bg-bg p-5 sm:p-7">
            <h1 className="text-[20px] font-semibold tracking-[-0.015em]">{title}</h1>
            {subtitle && (
              <p className="mt-1 text-[13.5px] leading-relaxed text-subtle">{subtitle}</p>
            )}
            <div className="mt-5">{children}</div>
          </div>
        </div>
      </main>
      <footer className="px-4 pb-6 text-center text-[12px] text-faint">
        Criptografia ponta a ponta · a senha e as chaves nunca saem do seu navegador
      </footer>
    </div>
  )
}
