// Markdown das mensagens, sem HTML cru (react-markdown não interpreta HTML por padrão) e sem buscar
// imagens remotas (vazaria o IP): imagens viram links. XSS aqui = vazamento da senha no desbloqueio.
// Bloco de código como no app (DESIGN §6): um tom só, com o cabeçalho (linguagem em pílula · Copiar).
import { isValidElement, useEffect, useState, type ReactNode } from 'react'
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Check, Copy } from 'lucide-react'
import { cx } from './ui'

/** Texto puro de uma árvore de nós do React (o código dentro do `<pre>`). */
function textOf(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement(node)) return textOf((node.props as { children?: ReactNode }).children)
  return ''
}

/** Copiar compacto (24 px, 12 `subtle`): cabeçalho do bloco de código e seções dos passos. */
export function CopyText({
  text,
  label = 'Copiar',
  className
}: {
  text: string
  label?: string
  className?: string
}) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (!done) return
    const t = setTimeout(() => setDone(false), 1400)
    return () => clearTimeout(t)
  }, [done])
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard?.writeText(text).then(
          () => setDone(true),
          () => {
            /* sem permissão de área de transferência */
          }
        )
      }}
      className={cx(
        'inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-1.5 text-[12px] text-subtle hover:bg-hover hover:text-fg',
        className
      )}
    >
      {done ? <Check className="size-3.5 text-success" /> : <Copy className="size-3.5" />}
      {done ? 'Copiado' : label}
    </button>
  )
}

function CodeBlock({ children }: { children?: ReactNode }) {
  const child = Array.isArray(children) ? children[0] : children
  const cls = isValidElement(child) ? ((child.props as { className?: string }).className ?? '') : ''
  const lang = /language-([\w+-]+)/.exec(cls)?.[1]
  return (
    <div className="code-block">
      <div className="code-head">
        <span className="code-lang">{lang ?? 'texto'}</span>
        <CopyText text={textOf(children).replace(/\n$/, '')} />
      </div>
      <pre>{children}</pre>
    </div>
  )
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className="md">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        urlTransform={(url) =>
          url.startsWith('clearchat-attachment:') ? '' : defaultUrlTransform(url)
        }
        components={{
          pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
          // a moldura (e a rolagem horizontal) fica no contêiner; a tabela o ocupa inteiro
          table: ({ children }) => (
            <div className="md-table">
              <table>{children}</table>
            </div>
          ),
          a: ({ href, children }) =>
            href ? (
              <a href={href} target="_blank" rel="noopener noreferrer nofollow">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
          img: ({ src, alt }) =>
            typeof src === 'string' && src ? (
              <a href={src} target="_blank" rel="noopener noreferrer nofollow">
                [imagem{alt ? `: ${alt}` : ''}]
              </a>
            ) : (
              <span className="text-subtle">[imagem{alt ? `: ${alt}` : ''}]</span>
            )
        }}
      >
        {text}
      </ReactMarkdown>
    </div>
  )
}
