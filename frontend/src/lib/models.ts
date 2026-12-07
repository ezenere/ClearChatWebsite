// Troca de modelo/provedor numa sessão e o marcador da interrupção (protocolo 1.21.0, §4.3.8) — a
// mesma regra do app (`@shared/models` → `modelSwitchIds`, `@shared/interrupted`). Puro.
import type { MessagePlain } from '../data/schemas'

type Meta = MessagePlain['meta']

/** O marcador da parada antes de qualquer texto: o `content` é o aviso que vai ao modelo, não texto do agente. */
export function isInterruptMarker(plain: Pick<MessagePlain, 'message' | 'meta'>): boolean {
  const m = plain.message
  return m?.role === 'assistant' && plain.meta?.kind === 'interrupt-notice' && !m.tool_calls?.length
}

/** Mesmo par (modelo, provedor)? `modelName` quando os dois têm, senão o `model`; provedor só com os dois. */
export function sameModelPair(a: Meta, b: Meta): boolean {
  const same = a.modelName && b.modelName ? a.modelName === b.modelName : a.model === b.model
  if (!same) return false
  return !a.providerName || !b.providerName || a.providerName === b.providerName
}

const DISPLAY_ONLY = new Set([
  'error',
  'memory-extraction',
  'voice-call',
  'compaction',
  'interrupt-notice'
])

/** Resposta da conversa que entra na comparação (com `model`, texto ou tool calls; fora as só de exibição). */
function comparable(plain: Pick<MessagePlain, 'message' | 'meta'>): boolean {
  const m = plain.message
  const meta = plain.meta ?? {}
  if (m?.role !== 'assistant' || typeof meta.model !== 'string' || !meta.model) return false
  if (meta.synthetic || (typeof meta.kind === 'string' && DISPLAY_ONLY.has(meta.kind))) return false
  const c: unknown = m.content
  const text = typeof c === 'string' ? !!c.trim() : Array.isArray(c) && c.length > 0
  return text || !!m.tool_calls?.length
}

/**
 * Ids das respostas antes das quais aparece "Agora: <modelo> · <provedor>": a 1ª cujo par difere do
 * da resposta anterior no caminho (nunca antes da 1ª resposta).
 */
export function modelSwitchIds(path: readonly { id: string; plain: MessagePlain }[]): Set<string> {
  const out = new Set<string>()
  let prev: Meta | null = null
  for (const { id, plain } of path) {
    if (!comparable(plain)) continue
    if (prev && !sameModelPair(prev, plain.meta)) out.add(id)
    prev = plain.meta
  }
  return out
}
