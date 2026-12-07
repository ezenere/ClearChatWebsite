// Chats só ao vivo de outros dispositivos (SYNC_PROTOCOL.md §23.10): em 1.8.0 o site mostra só a
// contagem e uma lista simples (título, host, modelo e o estado do chat como a bolinha dos apps). Não
// abre, não lê histórico, não manda comandos.
import { useEffect, useMemo, useState } from 'react'
import { Monitor, Radio, Smartphone } from 'lucide-react'
import { StatusDot, cx } from '../../components/ui'
import {
  infoKey,
  type LiveChatInfo,
  liveActivity,
  liveReconnecting,
  openLiveChat
} from '../../data/liveChats'
import { modelLabel } from '../../lib/format'
import { useLiveChats } from '../../state/liveChats'
import { useSession } from '../../state/session'

const isPhone = (platform: string) => platform === 'android' || platform === 'ios'

export default function LiveChats() {
  const chats = useLiveChats((s) => s.chats)
  const supported = useLiveChats((s) => s.supported)
  const stream = useSession((s) => s.vault?.sk.stream ?? null)
  const userId = useSession((s) => s.user?.id ?? null)
  // plaintext decifrado só em memória, nesta tela (some ao bloquear: o painel desmonta)
  const [infos, setInfos] = useState<Record<string, LiveChatInfo | null>>({})

  useEffect(() => {
    if (!stream || !userId) return
    const todo = Object.values(chats)
      .map((e) => e.chat)
      .filter((c) => !(infoKey(c) in infos))
    if (!todo.length) return
    let alive = true
    void Promise.all(
      todo.map(async (c) => [infoKey(c), await openLiveChat(stream, userId, c)] as const)
    ).then((got) => {
      if (alive) setInfos((prev) => ({ ...prev, ...Object.fromEntries(got) }))
    })
    return () => {
      alive = false
    }
  }, [chats, infos, stream, userId])

  const rows = useMemo(
    () =>
      Object.values(chats)
        .map((e) => ({ e, info: infos[infoKey(e.chat)] }))
        // undefined = decifrando; null = não decifrou (o item não aparece, §23.4)
        .filter((r): r is { e: (typeof r)['e']; info: LiveChatInfo } => !!r.info)
        .sort((a, b) => b.info.updatedAt - a.info.updatedAt),
    [chats, infos]
  )

  if (!supported && !rows.length) return null
  return (
    <section className="mb-8" aria-label="Chats ao vivo">
      <header className="mb-3">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-fg">Chats ao vivo</h2>
          <span className="text-[13px] text-subtle" data-testid="live-count">
            {rows.length === 0
              ? 'nenhum agora'
              : `${rows.length} chat${rows.length === 1 ? '' : 's'}`}
          </span>
        </div>
        <p className="mt-0.5 text-[13px] leading-relaxed text-subtle">
          Chats só ao vivo ficam guardados só no dispositivo que os executa e aparecem aqui enquanto
          o app dele estiver aberto e conectado. Para abrir e conversar, use o app.
        </p>
      </header>
      {rows.length > 0 && (
        <ul className="group-card">
          {rows.map(({ e, info }) => {
            const activity = liveActivity(e, info)
            const away = liveReconnecting(e)
            const host = e.chat.host.name || 'outro dispositivo'
            const Device = isPhone(e.chat.host.platform) ? Smartphone : Monitor
            const model = info.model ? modelLabel(info.model, info.modelName) : null
            return (
              <li key={e.chat.chat_id} className="group-row" data-testid="live-row">
                <span className="icon-tile">
                  <Radio />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] leading-5 font-medium text-fg">{info.title}</p>
                  {/* só o ícone + o nome do host; na queda, "Reconectando <host>" esmaecido */}
                  <p
                    className={cx(
                      'mt-0.5 flex min-w-0 items-center gap-1.5 text-[13px] leading-[18px]',
                      away ? 'text-faint' : 'text-subtle'
                    )}
                    data-testid="live-host"
                  >
                    <Device className="size-3.5 shrink-0" aria-hidden />
                    <span className="truncate">
                      {away ? `Reconectando ${host}` : host}
                      {model && (
                        <span className="text-faint" title={info.model ?? undefined}>
                          {' '}
                          · {model}
                          {info.providerName ? ` · ${info.providerName}` : ''}
                        </span>
                      )}
                    </span>
                  </p>
                </div>
                <StatusDot activity={activity} className="mr-1" />
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
