// Conversas: lista decifrada (título, atualização, tamanho), ver e apagar.
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ChevronRight, MessageSquare, MessagesSquare, RefreshCw, Trash2 } from 'lucide-react'
import { isApiError } from '../../api'
import { toast } from '../../components/toast'
import {
  Alert,
  Button,
  ConfirmDialog,
  EmptyState,
  IconButton,
  SearchInput,
  Spinner
} from '../../components/ui'
import { type ChatSummary, listChats } from '../../data/chats'
import { errorMessage } from '../../lib/errors'
import { formatBytes, formatDateTime, relativeTime } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { useLiveRefresh } from '../../state/live'
import { useSession } from '../../state/session'
import LiveChats from './LiveChats'
import { PageHeader } from './PanelLayout'

export default function Chats() {
  const repo = useSession((s) => s.vault!.repo)
  const { data, error, loading, reload } = useAsync(() => listChats(repo), [repo])
  const [q, setQ] = useState('')
  const [toDelete, setToDelete] = useState<ChatSummary | null>(null)
  const [deleting, setDeleting] = useState(false)
  useLiveRefresh(['chat', 'session', 'message'], () => void reload(true))

  const chats = useMemo(() => {
    const list = data?.chats ?? []
    const term = q.trim().toLowerCase()
    return term ? list.filter((c) => c.title.toLowerCase().includes(term)) : list
  }, [data, q])
  const total = useMemo(() => (data?.chats ?? []).reduce((n, c) => n + c.size, 0), [data])

  const remove = async () => {
    if (!toDelete) return
    setDeleting(true)
    try {
      await repo.remove(toDelete.entry.change)
      toast('Conversa apagada em todos os dispositivos.')
      setToDelete(null)
      await reload(true)
    } catch (e) {
      toast(
        isApiError(e, 'chat_busy')
          ? 'Esta conversa está rodando em um dispositivo agora. Tente quando o turno terminar.'
          : errorMessage(e),
        'error'
      )
    } finally {
      setDeleting(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Conversas"
        description="Decifradas aqui no navegador. Apagar uma conversa a remove de todos os seus dispositivos."
        actions={
          <Button
            size="sm"
            variant="ghost"
            icon={<RefreshCw />}
            onClick={() => void reload()}
            aria-label="Recarregar"
          >
            <span className="hidden sm:inline">Recarregar</span>
          </Button>
        }
      />
      {error && (
        <Alert tone="danger" className="mb-4">
          {error}
        </Alert>
      )}
      {data?.broken.length ? (
        <Alert tone="warning" className="mb-4">
          {data.broken.length} conversa(s) não puderam ser decifradas ({data.broken[0].error}).
        </Alert>
      ) : null}
      <LiveChats />
      {loading && !data ? (
        <div className="py-16 text-center">
          <Spinner label="Decifrando conversas…" />
        </div>
      ) : !data?.chats.length ? (
        <EmptyState icon={<MessagesSquare />} title="Nenhuma conversa ainda">
          As conversas aparecem aqui quando o app sincroniza com esta conta.
        </EmptyState>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <SearchInput
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Filtrar por título"
              aria-label="Filtrar conversas"
              wrapperClassName="w-full sm:w-64"
            />
            <span className="text-[13px] text-subtle">
              {data.chats.length} conversa{data.chats.length === 1 ? '' : 's'} ·{' '}
              {formatBytes(total)} cifrados
            </span>
          </div>
          <ul className="group-card">
            {chats.map((c) => (
              <li key={c.id} className="group-row group hover:bg-hover">
                <span className="icon-tile group-hover:text-fg">
                  <MessageSquare />
                </span>
                <div className="min-w-0 flex-1">
                  {/* o link cobre a linha toda (after:inset-0); o Apagar fica por cima (z-10) */}
                  <Link
                    to={`/app/chats/${encodeURIComponent(c.id)}`}
                    className="block truncate text-[14px] leading-5 font-medium text-fg outline-none after:absolute after:inset-0 focus-visible:after:ring-[1.5px] focus-visible:after:ring-subtle focus-visible:after:ring-inset"
                  >
                    {c.title}
                  </Link>
                  <p className="mt-0.5 truncate text-[13px] leading-[18px] text-subtle">
                    <span title={formatDateTime(c.updatedAt)}>{relativeTime(c.updatedAt)}</span>
                    {' · '}
                    {c.messages} mensage{c.messages === 1 ? 'm' : 'ns'}
                    {' · '}
                    {formatBytes(c.size)}
                  </p>
                </div>
                <IconButton
                  size="sm"
                  tone="danger"
                  label={`Apagar ${c.title}`}
                  onClick={() => setToDelete(c)}
                  className="relative z-10 pointer-fine:opacity-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100"
                >
                  <Trash2 />
                </IconButton>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-faint" />
              </li>
            ))}
            {!chats.length && (
              <li className="group-row justify-center text-[13px] text-subtle">Nada encontrado.</li>
            )}
          </ul>
        </>
      )}
      <ConfirmDialog
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        onConfirm={remove}
        busy={deleting}
        danger
        title="Apagar conversa?"
        confirmLabel="Apagar"
      >
        <p>
          <b className="text-fg">{toDelete?.title}</b> será apagada com todas as sessões e
          mensagens, em todos os seus dispositivos. Não dá para desfazer.
        </p>
      </ConfirmDialog>
    </>
  )
}
