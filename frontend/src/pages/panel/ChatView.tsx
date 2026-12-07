// Conversa (somente leitura): sessão principal + subagentes. Mostra o caminho ativo da árvore de versões
// (§4.3.8) escolhido no app (`session.branchSel`); trocar de versão aqui é só na tela (§4.3.7). Desenho
// do chat do app (ClearChatDesktop/DESIGN.md §6): coluna de ~760 px com a margem esquerda para o trilho.
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, Bot, ChevronRight, GitBranch, Info, Trash2 } from 'lucide-react'
import { isApiError } from '../../api'
import { MessageList } from '../../components/MessageList'
import { toast } from '../../components/toast'
import { Alert, Badge, Button, ConfirmDialog, EmptyState, Spinner, cx } from '../../components/ui'
import { activePath, buildTree, siblingInfo, type BranchSel } from '../../data/branches'
import { loadChat, messageNode, type SessionView } from '../../data/chats'
import { isVoiceCallDisabled } from '../../data/voice'
import { errorMessage } from '../../lib/errors'
import { formatDateTime, modelLabel, relativeTime, savedModelName } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { useLiveRefresh } from '../../state/live'
import { useSession } from '../../state/session'

/** Coluna da conversa: ~760 px; no celular, 12 px a mais à esquerda para a coluna do trilho. */
const COLUMN = 'mx-auto w-full max-w-[760px]'

function Subagent({ view }: { view: SessionView }) {
  const [open, setOpen] = useState(false)
  const s = view.entry.plain
  // subsessões são lineares; o caminho ativo só protege contra versões soltas
  const path = useMemo(
    () => activePath(buildTree(view.messages, messageNode), view.branchSel),
    [view]
  )
  return (
    <div>
      <button
        className="group-row w-full text-left hover:bg-hover"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <ChevronRight
          className={cx(
            'size-3.5 shrink-0 text-faint transition-transform duration-150',
            open && 'rotate-90'
          )}
          aria-hidden
        />
        <span className="icon-tile" aria-hidden>
          <Bot />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] text-fg">{s.title || 'Subagente'}</p>
          {s.task && <p className="mt-0.5 truncate text-[13px] text-subtle">{s.task}</p>}
        </div>
        <span
          className="hidden max-w-[40%] shrink-0 truncate text-[12px] text-subtle sm:inline"
          title={s.model}
        >
          {modelLabel(s.model, savedModelName(view.messages, s.model))}
        </span>
      </button>
      {open && (
        <div className="border-t border-border py-3 pr-4 pl-9 sm:pl-10">
          {path.length ? (
            <MessageList messages={path} />
          ) : (
            <p className="text-[13px] text-subtle">Sem mensagens.</p>
          )}
        </div>
      )}
    </div>
  )
}

export default function ChatView() {
  const { chatId = '' } = useParams()
  const repo = useSession((s) => s.vault!.repo)
  const navigate = useNavigate()
  const { data, error, loading, reload } = useAsync(() => loadChat(repo, chatId), [repo, chatId])
  const [confirm, setConfirm] = useState(false)
  const [deleting, setDeleting] = useState(false)
  useLiveRefresh(['chat', 'session', 'message'], () => void reload(true), { scope: chatId })

  // Versões: o padrão é a do app (`branchSel` sincronizado). Trocar aqui só muda a tela — `overrides`
  // em estado local, descartado quando o `branchSel` sincronizado ou a conversa mudam.
  const main = data?.main ?? null
  const syncKey = `${chatId}|${main?.entry.change.id ?? ''}|${JSON.stringify(main?.branchSel ?? {})}`
  const [local, setLocal] = useState<{ key: string; sel: BranchSel }>({ key: '', sel: {} })
  const overrides = local.key === syncKey ? local.sel : null
  const branches = useMemo(() => {
    if (!main) return null
    const tree = buildTree(main.messages, messageNode)
    const appPath = activePath(tree, main.branchSel)
    const path = overrides ? activePath(tree, { ...main.branchSel, ...overrides }) : appPath
    const differs =
      path.length !== appPath.length || path.some((m, i) => m.change.id !== appPath[i].change.id)
    return { tree, path, differs }
  }, [main, overrides])

  const remove = async () => {
    if (!data) return
    setDeleting(true)
    try {
      await repo.remove(data.chat.change)
      toast('Conversa apagada em todos os dispositivos.')
      navigate('/app', { replace: true })
    } catch (e) {
      toast(
        isApiError(e, 'chat_busy')
          ? 'Esta conversa está rodando em um dispositivo agora. Tente quando o turno terminar.'
          : errorMessage(e),
        'error'
      )
      setDeleting(false)
    }
  }

  const back = (
    <Link
      to="/app"
      className="-ml-1.5 mb-4 inline-flex h-7 items-center gap-1.5 rounded-lg px-1.5 text-[13px] text-subtle hover:bg-hover hover:text-fg"
    >
      <ArrowLeft className="size-3.5" /> Conversas
    </Link>
  )

  if (loading && !data)
    return (
      <div className={COLUMN}>
        {back}
        <div className="py-16 text-center">
          <Spinner label="Decifrando a conversa…" />
        </div>
      </div>
    )
  if (error)
    return (
      <div className={COLUMN}>
        {back}
        <Alert tone="danger">{error}</Alert>
      </div>
    )
  if (!data)
    return (
      <div className={COLUMN}>
        {back}
        <EmptyState icon={<Info />} title="Conversa não encontrada">
          Ela pode ter sido apagada em outro dispositivo.
        </EmptyState>
      </div>
    )

  const chat = data.chat.plain
  const model = (chat.config?.model as string | undefined) ?? data.main?.entry.plain.model
  // o nome do modelo (1.21.0): o gravado nas respostas; sem ele, o id sem o prefixo
  const modelName = model
    ? modelLabel(model, savedModelName(data.main?.messages ?? [], model))
    : null
  return (
    <div className={COLUMN}>
      {back}
      <div className="mb-6 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[21px] leading-tight font-semibold tracking-[-0.02em] [overflow-wrap:anywhere]">
            {chat.title || 'Sem título'}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <Badge tone="accent">somente leitura</Badge>
            {isVoiceCallDisabled(chat.config) && <Badge>Chamada de voz: desligada</Badge>}
            {/* metadados em texto corrido: cada item quebra inteiro (o "·" vai com o seguinte) */}
            <span className="min-w-0 text-[12px] leading-5 text-subtle">
              {model && (
                <span className="[overflow-wrap:anywhere]" title={model}>
                  {modelName}{' '}
                </span>
              )}
              <span className="whitespace-nowrap" title={formatDateTime(chat.updatedAt)}>
                {model && '· '}atualizada {relativeTime(chat.updatedAt)}
              </span>{' '}
              <span className="whitespace-nowrap">· criada {formatDateTime(chat.createdAt)}</span>
            </span>
          </div>
        </div>
        <Button
          variant="danger-soft"
          size="sm"
          className="-mr-2 shrink-0"
          icon={<Trash2 />}
          onClick={() => setConfirm(true)}
        >
          Apagar
        </Button>
      </div>
      {data.broken > 0 && (
        <Alert tone="warning" className="mb-4">
          {data.broken} registro(s) desta conversa não puderam ser decifrados.
        </Alert>
      )}
      {branches?.differs && (
        <div
          role="status"
          data-testid="branch-banner"
          className="chat-banner sticky top-16 z-20 mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl px-4 py-2.5 text-[13px] lg:top-3"
        >
          <GitBranch className="size-4 shrink-0 text-accent-strong" aria-hidden />
          <span className="text-muted">Você está vendo outra versão</span>
          <span className="hidden text-faint sm:inline" aria-hidden>
            ·
          </span>
          <button
            type="button"
            className="font-medium text-accent-strong hover:underline"
            onClick={() => setLocal({ key: '', sel: {} })}
          >
            Voltar à versão do app
          </button>
        </div>
      )}
      {/* a coluna do trilho fica pendurada na margem esquerda: no celular, 12 px a mais para ela */}
      <div className="pl-3 sm:pl-0">
        {branches?.path.length ? (
          <MessageList
            messages={branches.path}
            branches={{
              info: (id) => siblingInfo(branches.tree, id),
              onSelect: (parentKey, childId) =>
                setLocal({ key: syncKey, sel: { ...overrides, [parentKey]: childId } })
            }}
          />
        ) : (
          <p className="text-[13px] text-subtle">Esta conversa não tem mensagens.</p>
        )}
      </div>
      {data.subagents.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-[15px] font-semibold tracking-[-0.01em]">
            Subagentes ({data.subagents.length})
          </h2>
          <div className="group-card divide-y divide-border">
            {data.subagents.map((v) => (
              <Subagent key={v.entry.change.id} view={v} />
            ))}
          </div>
        </section>
      )}
      <p className="mt-10 text-center text-[12px] text-faint">
        Para continuar esta conversa, abra-a no app — o site só mostra o histórico.
      </p>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={remove}
        busy={deleting}
        danger
        title="Apagar conversa?"
        confirmLabel="Apagar"
      >
        <p>
          <b className="text-fg">{chat.title}</b> será apagada com todas as sessões e mensagens, em
          todos os seus dispositivos. Não dá para desfazer.
        </p>
      </ConfirmDialog>
    </div>
  )
}
