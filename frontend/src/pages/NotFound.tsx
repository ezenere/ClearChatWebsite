import { Link } from 'react-router'
import { ArrowLeft } from 'lucide-react'
import { AppIcon } from '../components/Logo'

// 404: um cartão (folha `bg`, raio 14) sobre a moldura, como as telas de entrada.
export default function NotFound() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-frame p-3 sm:p-4">
      <div className="flex w-full max-w-sm animate-modal-in flex-col items-center rounded-card border border-border bg-bg px-6 py-8 text-center">
        <AppIcon className="mb-5 size-12" />
        <p className="font-mono text-[13px] text-subtle">404</p>
        <h1 className="mt-1 text-[20px] font-semibold tracking-[-0.015em]">
          Página não encontrada
        </h1>
        <Link
          to="/"
          className="press mt-6 inline-flex h-9 items-center gap-2 rounded-lg bg-hover px-3.5 text-[13.5px] font-medium text-fg hover:bg-active"
        >
          <ArrowLeft aria-hidden className="size-4" />
          Voltar ao início
        </Link>
      </div>
    </div>
  )
}
