// "Por dentro": capturas do app (src/assets/screenshots/v2/<cena>-<dark|light>.webp), no tema do
// sistema — cada cena tem as duas versões e o navegador escolhe pela media query.
import { useState } from 'react'
import { cx } from '../../components/ui'

const FILES = import.meta.glob('../../assets/screenshots/v2/*.webp', {
  eager: true,
  query: '?url',
  import: 'default'
}) as Record<string, string>

function shot(id: string, scheme: 'dark' | 'light'): string | undefined {
  return FILES[`../../assets/screenshots/v2/${id}-${scheme}.webp`]
}

const SCENES: { id: string; title: string; text: string }[] = [
  {
    id: 'aprovacao',
    title: 'Aprovações',
    text: 'Antes do deploy, o agente pede aprovação sub-comando a sub-comando — até os que rodam via ssh.'
  },
  {
    id: 'chamada',
    title: 'Chamada de voz',
    text: 'A transcrição ao vivo na barra da chamada, e o agente no terminal enquanto vocês conversam.'
  },
  {
    id: 'questionario',
    title: 'Questionário do agente',
    text: 'O agente pergunta com ícones, descrições e múltipla escolha, no lugar do campo de mensagem.'
  },
  {
    id: 'arquivos',
    title: 'Arquivos ao lado',
    text: 'O relatório em markdown que o agente escreveu abre ao lado da conversa.'
  },
  {
    id: 'conectores',
    title: 'Conectores MCP',
    text: 'Conectores locais e remotos, com login OAuth e o estado de cada um.'
  },
  {
    id: 'configuracoes',
    title: 'Configurações do chat',
    text: 'Configurações em páginas, com um resumo do que mudou em cada uma.'
  }
]

export function Gallery() {
  const scenes = SCENES.filter((s) => shot(s.id, 'dark'))
  const [i, setI] = useState(0)
  if (!scenes.length) return null
  const cur = scenes[Math.min(i, scenes.length - 1)]
  const light = shot(cur.id, 'light')
  return (
    <div>
      <div
        className="-mx-4 flex gap-1 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0"
        role="tablist"
        aria-label="Capturas de tela"
      >
        {scenes.map((s, k) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={cur.id === s.id}
            onClick={() => setI(k)}
            className={cx(
              'press h-9 shrink-0 rounded-full px-4 text-[13.5px] font-medium whitespace-nowrap',
              cur.id === s.id ? 'lp-pill text-fg' : 'text-muted hover:bg-hover hover:text-fg'
            )}
          >
            {s.title}
          </button>
        ))}
      </div>
      <figure data-reveal className="mt-6">
        <div className="lp-window lp-edge overflow-hidden rounded-[18px] p-1.5">
          <picture key={cur.id} className="block animate-fade-in">
            {light && <source srcSet={light} media="(prefers-color-scheme: light)" />}
            <img
              src={shot(cur.id, 'dark')}
              alt={`${cur.title}: ${cur.text}`}
              width={1600}
              height={1000}
              loading="lazy"
              decoding="async"
              className="block h-auto w-full rounded-[13px]"
            />
          </picture>
        </div>
        <figcaption className="mt-4 text-center text-[14px] text-subtle">{cur.text}</figcaption>
      </figure>
    </div>
  )
}
