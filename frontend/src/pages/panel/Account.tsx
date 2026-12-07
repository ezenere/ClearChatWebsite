// Conta: nome, uso e cotas; zona de perigo (zerar criptografia, apagar conta) com código por e-mail.
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { LogOut, Pencil } from 'lucide-react'
import { api } from '../../api'
import { CodeInput } from '../../components/CodeInput'
import { toast } from '../../components/toast'
import {
  Alert,
  Button,
  Card,
  Field,
  IconButton,
  InfoRow,
  Input,
  ListRow,
  Modal,
  Spinner,
  cx
} from '../../components/ui'
import { errorMessage } from '../../lib/errors'
import { formatBytes, formatDate } from '../../lib/format'
import { useAsync } from '../../lib/useAsync'
import { useSession } from '../../state/session'
import { PageHeader } from './PanelLayout'

type Danger = 'delete_account' | 'reset_keys'

function Usage({
  label,
  used,
  limit,
  bytes
}: {
  label: string
  used: number
  limit: number | null
  bytes?: boolean
}) {
  const fmt = (n: number) => (bytes ? formatBytes(n) : n.toLocaleString('pt-BR'))
  const pct = limit ? Math.min(100, (used / limit) * 100) : 0
  // célula da grade de uso: rótulo 13 `subtle`, valor 17/600, limite 12 `faint`, barra de 4 px
  return (
    <div className="px-4 py-3.5 sm:px-5">
      <p className="text-[13px] text-subtle">{label}</p>
      <p className="mt-0.5 text-[17px] leading-6 font-semibold tracking-[-0.01em] tabular-nums">
        {fmt(used)}
      </p>
      <p className="text-[12px] text-faint">{limit == null ? 'sem limite' : `de ${fmt(limit)}`}</p>
      {limit != null && (
        <div className="mt-2 h-1 rounded-full bg-active">
          <div
            className={cx('h-1 rounded-full', pct >= 90 ? 'bg-warning' : 'bg-accent')}
            style={{ width: `${pct}%` }}
          />
        </div>
      )}
    </div>
  )
}

function DangerFlow({ kind, onClose }: { kind: Danger; onClose: () => void }) {
  const { user, endSession } = useSession()
  const navigate = useNavigate()
  const [stage, setStage] = useState<'confirm' | 'code'>('confirm')
  const [ack, setAck] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isDelete = kind === 'delete_account'
  const expected = isDelete ? (user?.email ?? '') : 'APAGAR'

  const send = async () => {
    setBusy(true)
    setError(null)
    try {
      await api().reauthRequest(kind)
      setStage('code')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  const confirm = async () => {
    setBusy(true)
    setError(null)
    try {
      if (isDelete) {
        await api().deleteAccount(code)
        endSession('Sua conta foi apagada.')
        navigate('/login', { replace: true })
      } else {
        await api().resetKeys(code)
        useSession.setState({ keys: null, vault: null, phase: 'needs_setup' })
        navigate('/setup', { replace: true })
      }
    } catch (e) {
      setError(errorMessage(e))
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title={isDelete ? 'Apagar conta' : 'Zerar criptografia'}
    >
      <div className="space-y-4">
        <Alert
          tone="danger"
          title={isDelete ? 'Tudo será apagado na hora' : 'Todos os dados da nuvem serão apagados'}
        >
          {isDelete
            ? 'Conta, dispositivos, conversas, provedores, memórias e anexos sincronizados são apagados do servidor imediatamente. Os dados locais dos seus dispositivos continuam neles.'
            : 'Use só se perdeu a senha e a chave de recuperação. Registros e anexos são apagados do servidor; você define uma senha nova e os dispositivos reenviam os dados que têm.'}
        </Alert>
        {error && <Alert tone="danger">{error}</Alert>}
        {stage === 'confirm' ? (
          <>
            <Field
              label={
                isDelete
                  ? `Digite seu e-mail (${expected}) para confirmar`
                  : 'Digite "APAGAR" para confirmar'
              }
            >
              {(id) => (
                <Input
                  id={id}
                  value={ack}
                  onChange={(e) => setAck(e.target.value)}
                  autoComplete="off"
                />
              )}
            </Field>
            <Button
              variant="danger"
              className="w-full"
              loading={busy}
              disabled={ack.trim().toLowerCase() !== expected.toLowerCase()}
              onClick={send}
            >
              Enviar código de confirmação
            </Button>
          </>
        ) : (
          <>
            <Field label={`Código enviado para ${user?.email}`}>
              {(id) => (
                <CodeInput id={id} value={code} onChange={setCode} autoFocus disabled={busy} />
              )}
            </Field>
            <Button
              variant="danger"
              className="w-full"
              loading={busy}
              disabled={code.length !== 6}
              onClick={confirm}
            >
              {isDelete ? 'Apagar minha conta' : 'Apagar dados e recomeçar'}
            </Button>
          </>
        )}
      </div>
    </Modal>
  )
}

export default function AccountPage() {
  const { logout } = useSession()
  const navigate = useNavigate()
  const { data, error, loading, reload } = useAsync(() => api().account(), [])
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [danger, setDanger] = useState<Danger | null>(null)

  const saveName = async () => {
    if (!name.trim()) return
    setBusy(true)
    try {
      const acc = await api().updateAccount(name.trim())
      useSession.setState((s) => ({ user: s.user ? { ...s.user, name: acc.name } : s.user }))
      toast('Nome atualizado.')
      setEditing(false)
      await reload(true)
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title="Conta"
        actions={
          <Button
            size="sm"
            icon={<LogOut />}
            onClick={() => void logout().then(() => navigate('/login'))}
          >
            Sair
          </Button>
        }
      />
      {error && (
        <Alert tone="danger" className="mb-4">
          {error}
        </Alert>
      )}
      {loading && !data ? (
        <div className="py-16 text-center">
          <Spinner label="Carregando…" />
        </div>
      ) : data ? (
        <div className="space-y-8">
          <Card title="Perfil" flush>
            <dl>
              <InfoRow label="Nome">
                {editing ? (
                  <div className="flex max-w-md flex-wrap items-center gap-2">
                    <Input
                      value={name}
                      maxLength={64}
                      autoFocus
                      onChange={(e) => setName(e.target.value)}
                      aria-label="Nome"
                      className="min-w-0 flex-1 basis-48"
                    />
                    <div className="flex gap-1.5">
                      <Button size="sm" variant="primary" loading={busy} onClick={saveName}>
                        Salvar
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                        Cancelar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    {data.name}
                    <IconButton
                      size="sm"
                      label="Editar nome"
                      className="-my-1"
                      onClick={() => {
                        setName(data.name)
                        setEditing(true)
                      }}
                    >
                      <Pencil />
                    </IconButton>
                  </span>
                )}
              </InfoRow>
              <InfoRow label="E-mail">
                <span className="break-all">{data.email}</span>
              </InfoRow>
              <InfoRow label="Conta criada">{formatDate(data.created_at)}</InfoRow>
            </dl>
          </Card>
          <Card title="Uso" description="Tamanhos dos dados cifrados guardados no servidor." flush>
            {/* grade com divisores de 1 px (o vão mostra a borda; as células têm o fundo da folha) */}
            <div className="grid grid-cols-2 gap-px bg-border md:grid-cols-4 [&>*]:bg-bg">
              <Usage label="Registros" used={data.usage.records} limit={data.quotas.records} />
              <Usage
                label="Dados"
                used={data.usage.record_bytes}
                limit={data.quotas.record_bytes}
                bytes
              />
              <Usage
                label="Anexos"
                used={data.usage.blob_bytes}
                limit={data.quotas.blob_bytes}
                bytes
              />
              <Usage label="Dispositivos" used={data.usage.devices} limit={data.quotas.devices} />
            </div>
          </Card>
          <Card title="Zona de perigo" flush>
            <ListRow
              stack
              title="Zerar criptografia"
              description="Perdeu a senha e a chave de recuperação? Apaga os dados da nuvem e recomeça com uma senha nova."
              actions={
                <Button
                  size="sm"
                  variant="danger-soft"
                  className="max-sm:-ml-3"
                  onClick={() => setDanger('reset_keys')}
                >
                  Zerar criptografia
                </Button>
              }
            />
            <ListRow
              stack
              title="Apagar conta"
              description="Remove a conta e tudo o que está no servidor, na hora."
              actions={
                <Button
                  size="sm"
                  variant="danger-soft"
                  className="max-sm:-ml-3"
                  onClick={() => setDanger('delete_account')}
                >
                  Apagar conta
                </Button>
              }
            />
          </Card>
        </div>
      ) : null}
      {danger && <DangerFlow kind={danger} onClose={() => setDanger(null)} />}
    </>
  )
}
