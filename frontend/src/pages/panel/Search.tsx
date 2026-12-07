// Pesquisa na web: chaves de API dos buscadores (registro `setting webSearchApiKeys`, §4.3.2) e a ordem
// configurada no app (`setting webSearchEngines`, só leitura aqui).
import { useId, useState, type FormEvent } from 'react'
import { ExternalLink, Save } from 'lucide-react'
import { toast } from '../../components/toast'
import { Alert, Badge, Button, Card, PasswordInput, Spinner, cx } from '../../components/ui'
import { matchesContext, type Entry } from '../../data/repo'
import {
  API_ENGINES,
  type ApiEngineId,
  type SettingPlain,
  type WebSearchApiKeys
} from '../../data/schemas'
import { errorMessage } from '../../lib/errors'
import { useAsync } from '../../lib/useAsync'
import { useLiveRefresh } from '../../state/live'
import { useSession } from '../../state/session'
import { PageHeader } from './PanelLayout'

const ENGINE_LABEL: Record<string, string> = {
  ddg: 'DuckDuckGo',
  'brave-site': 'Brave (site)',
  'brave-api': 'Brave Search API',
  exa: 'Exa',
  tavily: 'Tavily'
}

interface EngineCfg {
  id: string
  enabled: boolean
}

/** Linha de card agrupado: nome do buscador + link do site à esquerda, campo da chave à direita. */
function KeyRow({
  label,
  site,
  placeholder,
  value,
  onChange
}: {
  label: string
  site: string
  placeholder: string
  value: string
  onChange: (v: string) => void
}) {
  const id = useId()
  return (
    <div className="group-row max-sm:flex-col max-sm:items-stretch max-sm:gap-2 max-sm:py-3">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block text-[14px] leading-5 font-medium text-fg">
          {label}
        </label>
        <a
          href={site}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-0.5 inline-flex items-center gap-1 rounded text-[13px] text-subtle hover:text-fg"
        >
          site <ExternalLink className="size-3" />
        </a>
      </div>
      <div className="sm:w-[300px]">
        <PasswordInput
          id={id}
          value={value}
          onChange={(ev) => onChange(ev.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          className="font-mono"
        />
      </div>
    </div>
  )
}

export default function Search() {
  const repo = useSession((s) => s.vault!.repo)
  const { data, error, loading, reload } = useAsync(async () => {
    const { records } = await repo.api.fetchRecords([
      { type: 'setting', id: 'webSearchApiKeys' },
      { type: 'setting', id: 'webSearchEngines' }
    ])
    // só os settings pedidos: registro de outro tipo/id/escopo devolvido pelo servidor é ignorado
    const wanted = ['webSearchApiKeys', 'webSearchEngines'].map((id) => ({
      type: 'setting',
      id,
      scope: null
    }))
    const full = await repo.fillOmitted(
      records.filter((r) => !r.deleted && wanted.some((w) => matchesContext(r, w)))
    )
    const out: { keys: Entry<SettingPlain<WebSearchApiKeys>> | null; engines: EngineCfg[] | null } =
      {
        keys: null,
        engines: null
      }
    for (const c of full) {
      const plain = await repo.decrypt<SettingPlain>(c, { type: 'setting', id: c.id, scope: null })
      if (c.id === 'webSearchApiKeys')
        out.keys = { change: c, plain: plain as SettingPlain<WebSearchApiKeys> }
      if (c.id === 'webSearchEngines' && Array.isArray(plain.value))
        out.engines = plain.value as EngineCfg[]
    }
    return out
  }, [repo])
  const [edits, setEdits] = useState<WebSearchApiKeys>({})
  const [busy, setBusy] = useState(false)
  useLiveRefresh(['setting'], () => void reload(true))

  const current = data?.keys?.plain.value ?? {}
  const draft: WebSearchApiKeys = { ...current, ...edits }
  const dirty = API_ENGINES.some((e) => (draft[e.id] ?? '') !== (current[e.id] ?? ''))

  const save = async (ev: FormEvent) => {
    ev.preventDefault()
    setBusy(true)
    try {
      const changed = API_ENGINES.filter((e) => (draft[e.id] ?? '') !== (current[e.id] ?? '')).map(
        (e) => e.id
      )
      await repo.save<SettingPlain<WebSearchApiKeys>>(
        { type: 'setting', id: 'webSearchApiKeys', scope: null },
        data?.keys ?? null,
        (cur) => {
          // reaplica só as chaves editadas por cima do valor atual (setting nunca é tombstone)
          const value: WebSearchApiKeys = { ...(cur?.value ?? {}) }
          for (const id of changed) {
            const v = (draft[id] ?? '').trim()
            if (v) value[id] = v
            else delete value[id]
          }
          return { ...(cur ?? {}), sv: 1, value }
        }
      )
      toast('Chaves salvas.')
      setEdits({})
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
        title="Pesquisa na web"
        description="Chaves dos buscadores com API usados pela ferramenta web_search do app. Ficam cifradas como o resto."
      />
      {error && (
        <Alert tone="danger" className="mb-4">
          {error}
        </Alert>
      )}
      {loading && !data ? (
        <div className="py-16 text-center">
          <Spinner label="Decifrando configurações…" />
        </div>
      ) : (
        <div className="space-y-8">
          <form onSubmit={save}>
            <Card title="Chaves de API" description="Deixe em branco para remover a chave." flush>
              {API_ENGINES.map((e) => (
                <KeyRow
                  key={e.id}
                  label={e.label}
                  site={e.site}
                  placeholder={e.hint}
                  value={draft[e.id] ?? ''}
                  onChange={(v) => setEdits((d) => ({ ...d, [e.id as ApiEngineId]: v }))}
                />
              ))}
            </Card>
            <div className="mt-3 flex justify-end">
              <Button
                type="submit"
                variant="primary"
                loading={busy}
                disabled={!dirty}
                icon={<Save />}
              >
                Salvar chaves
              </Button>
            </div>
          </form>
          <Card
            title="Ordem dos buscadores"
            description="A ordem (prioridade, com fallback) e quais ficam ligados são configurados no app, em Configurações → Pesquisa na web."
            flush
          >
            {data?.engines?.length ? (
              <ol>
                {data.engines.map((e, i) => (
                  <li key={e.id} className="group-row">
                    <span className="icon-tile font-mono text-[13px] tabular-nums">{i + 1}</span>
                    <span
                      className={cx(
                        'min-w-0 flex-1 truncate text-[14px] leading-5 font-medium',
                        e.enabled ? 'text-fg' : 'text-subtle'
                      )}
                    >
                      {ENGINE_LABEL[e.id] ?? e.id}
                    </span>
                    <span className="flex shrink-0 flex-wrap justify-end gap-1.5">
                      {API_ENGINES.some((a) => a.id === e.id) &&
                        !current[e.id as ApiEngineId] &&
                        e.enabled && <Badge tone="warning">sem chave</Badge>}
                      {e.enabled ? <Badge tone="success">ligado</Badge> : <Badge>desligado</Badge>}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="group-row text-[13px] text-subtle">
                Nenhuma ordem sincronizada ainda (o app usa o padrão).
              </p>
            )}
          </Card>
        </div>
      )}
    </>
  )
}
