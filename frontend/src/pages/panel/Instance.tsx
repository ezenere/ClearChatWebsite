// Informações da instância (GET /api/info) e o que o servidor consegue ver.
import { CheckCircle2, CircleSlash, Download, Eye, EyeOff } from 'lucide-react'
import { publicBaseUrl, SITE_VERSION } from '../../api/config'
import { PROTOCOL } from '../../api/client'
import { Alert, Badge, Card, InfoRow } from '../../components/ui'
import { useSession } from '../../state/session'
import { PageHeader } from './PanelLayout'

function Flag({ on, label }: { on: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2 text-[13.5px]">
      {on ? (
        <CheckCircle2 aria-hidden className="size-4 shrink-0 text-success" />
      ) : (
        <CircleSlash aria-hidden className="size-4 shrink-0 text-faint" />
      )}
      <span className={on ? 'text-fg' : 'text-subtle'}>{label}</span>
    </li>
  )
}

export default function Instance() {
  const info = useSession((s) => s.info)
  if (!info) return null
  const compatible = PROTOCOL >= info.protocol.min && PROTOCOL <= info.protocol.max
  return (
    <>
      <PageHeader
        title="Instância"
        description="O servidor de sync em que esta conta vive. Qualquer pessoa pode hospedar o seu."
      />
      <div className="space-y-8">
        <section>
          <Card
            title={info.name}
            flush
            actions={
              info.links.download && (
                <a
                  href={info.links.download}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="press inline-flex h-8 items-center gap-2 rounded-lg bg-hover px-3 text-[13px] font-medium text-fg hover:bg-active"
                >
                  <Download aria-hidden className="size-3.5" /> Baixar o app
                </a>
              )
            }
          >
            <dl>
              <InfoRow label="Endereço">
                <span className="font-mono text-[13px] break-all">
                  {info.base_url || publicBaseUrl()}
                </span>
              </InfoRow>
              <InfoRow label="Versão do servidor">
                <span className="font-mono text-[13px]">{info.server_version}</span>
              </InfoRow>
              <InfoRow label="Protocolo">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[13px]">
                    {info.protocol.version} (v{info.protocol.min}–v{info.protocol.max})
                  </span>
                  {compatible ? (
                    <Badge tone="success">compatível</Badge>
                  ) : (
                    <Badge tone="danger">incompatível</Badge>
                  )}
                </span>
              </InfoRow>
              <InfoRow label="Site">
                <span className="font-mono text-[13px]">
                  {SITE_VERSION} · protocolo v{PROTOCOL}
                </span>
              </InfoRow>
            </dl>
            {/* divisor recuado 16 px, como entre as linhas do card */}
            <ul className="relative flex flex-wrap gap-x-6 gap-y-2 px-4 py-3.5 before:absolute before:top-0 before:right-0 before:left-4 before:border-t before:border-border">
              <Flag on={info.features.signupOpen} label="Cadastro aberto" />
              <Flag on={!!info.features.captcha} label="Captcha (Turnstile)" />
              <Flag on={info.features.landing} label="Página inicial pública" />
            </ul>
          </Card>
          {!compatible && (
            <Alert tone="danger" className="mt-3">
              Este servidor usa uma versão incompatível do protocolo (servidor {info.protocol.min}–
              {info.protocol.max}, site {PROTOCOL}). Atualize o servidor ou o site.
            </Alert>
          )}
        </section>
        <Card
          title="O que o servidor vê"
          description="Zero-knowledge: tudo que é seu é cifrado antes de sair do dispositivo."
          flush
        >
          <div className="grid sm:grid-cols-2">
            <div className="px-4 py-4 sm:px-5">
              <p className="mb-2 flex items-center gap-1.5 text-[13px] font-medium text-muted">
                <Eye aria-hidden className="size-4 text-subtle" /> Em claro
              </p>
              <ul className="list-disc space-y-1 pl-5 text-[13.5px] leading-relaxed text-subtle marker:text-faint">
                <li>e-mail e nome da conta</li>
                <li>dispositivos (nome, plataforma, último acesso)</li>
                <li>tipos, ids e tamanhos dos registros</li>
                <li>quais mensagens pertencem ao mesmo chat</li>
              </ul>
            </div>
            <div className="border-t border-border px-4 py-4 sm:border-t-0 sm:border-l sm:px-5">
              <p className="mb-2 flex items-center gap-1.5 text-[13px] font-medium text-muted">
                <EyeOff aria-hidden className="size-4 text-success" /> Cifrado (ilegível para o
                servidor)
              </p>
              <ul className="list-disc space-y-1 pl-5 text-[13.5px] leading-relaxed text-subtle marker:text-faint">
                <li>conteúdo das mensagens e títulos</li>
                <li>chaves de API e configurações</li>
                <li>memórias, skills e anexos</li>
                <li>sua senha e a chave de recuperação (nunca enviadas)</li>
              </ul>
            </div>
          </div>
        </Card>
      </div>
    </>
  )
}
