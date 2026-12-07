// Trilho do agente (./rail.ts, cópia do app): bolinhas (cheia no raciocínio e nas tools, vazada na
// chamada que começa com texto/arquivos), linha só entre a primeira e a última bolinha do trecho, faixa
// entre chamadas (tracejada quando a linha passa) e o rodapé do fim. Portado de
// ClearChatDesktop/e2e/rail.test.ts (node:test → vitest), mesmos casos.
import { describe, expect, it } from 'vitest'
import { callLines, dotOf, planRail, SOLO_RAIL, type BlockKind, type RailEntry } from './rail'

const call = (id: string, blocks: BlockKind[], extra: Partial<RailEntry> = {}): RailEntry => ({
  id,
  blocks,
  tools: blocks.some((k) => k === 'tool' || k === 'files'),
  ...extra
})
const brk = (id: string): RailEntry => ({ id, blocks: null, tools: false })
/** Desenho compacto: `•` bolinha, `○` vazada, `|` linha inteira, `^`/`v` meia linha, `.` nada. */
const draw = (kinds: BlockKind[], e: ReturnType<typeof planRail>, id: string): string => {
  const { lines, dashed } = callLines(kinds, e.get(id)!)
  const s = lines
    .map((l) =>
      l.dot ? `${l.up ? '^' : ''}${l.hollow ? '○' : '•'}${l.down ? 'v' : ''}` : l.up ? '|' : '.'
    )
    .join(' ')
  const after = e.get(id)!.after
  return after === 'gap' ? `${s} ${dashed ? '┊' : '_'}` : after === 'end' ? `${s} =` : s
}

describe('trilho do agente (lib/rail)', () => {
  it('turno com tools: linha da 1ª à última bolinha, faixa tracejada entre chamadas, resposta final sem linha', () => {
    const a: BlockKind[] = ['reasoning', 'text', 'tool', 'tool']
    const b: BlockKind[] = ['reasoning', 'tool']
    const c: BlockKind[] = ['reasoning', 'text']
    const p = planRail([brk('u'), call('a', a), call('b', b), call('c', c)], false)
    expect(draw(a, p, 'a')).toBe('•v | ^•v ^•v ┊')
    expect(draw(b, p, 'b')).toBe('^•v ^•v ┊')
    // o raciocínio da última chamada tem bolinha (a linha termina nele); o texto final fica sem linha
    expect(draw(c, p, 'c')).toBe('^• . =')
  })

  it('última chamada sem raciocínio: a resposta final abre com a bolinha vazada (a linha termina nela)', () => {
    const a: BlockKind[] = ['tool']
    const b: BlockKind[] = ['text']
    const p = planRail([call('a', a), call('b', b)], false)
    expect(draw(a, p, 'a')).toBe('•v ┊')
    expect(draw(b, p, 'b')).toBe('^○ =')
  })

  it('sem tool nenhuma: o raciocínio fica sem bolinha e sem linha', () => {
    const a: BlockKind[] = ['reasoning', 'text']
    const p = planRail([brk('u'), call('a', a)], false)
    expect(p.get('a')!.marked).toBe(false)
    expect(draw(a, p, 'a')).toBe('. . =')
  })

  it('arquivos no meio: sem bolinha, com a linha ao lado entre duas tools', () => {
    const a: BlockKind[] = ['tool', 'files', 'tool']
    const p = planRail([call('a', a), call('b', ['text'])], false)
    expect(draw(a, p, 'a')).toBe('•v | ^•v ┊')
    // chamada que começa com os arquivos: a vazada fica neles
    const f: BlockKind[] = ['files', 'tool']
    const q = planRail([call('x', ['tool']), call('f', f), call('y', ['text'])], false)
    expect(draw(f, q, 'f')).toBe('^○v ^•v ┊')
  })

  it('chamada que começa com texto: vazada no texto, a linha começa nele; texto depois do raciocínio sem bolinha', () => {
    const a: BlockKind[] = ['text', 'tool']
    const p = planRail([call('a', a), call('b', ['reasoning', 'text'])], false)
    expect(draw(a, p, 'a')).toBe('○v ^•v ┊')
    expect(draw(['reasoning', 'text'], p, 'b')).toBe('^• . =')
  })

  it('rodando: a faixa da última chamada já aparece, sem linha nem tracejado até a próxima chegar', () => {
    const a: BlockKind[] = ['reasoning', 'tool']
    const p = planRail([brk('u'), call('a', a)], true)
    expect(draw(a, p, 'a')).toBe('•v ^• _')
    // a próxima chamada começou (rascunho): a linha desce da tool e a faixa vira tracejada
    const d = planRail(
      [brk('u'), call('a', a), call('draft', ['reasoning'], { draft: true })],
      false
    )
    expect(draw(a, d, 'a')).toBe('•v ^•v ┊')
    // parado / turno terminou sem resposta final: rodapé do fim, a linha termina na última tool
    const q = planRail([brk('u'), call('a', a)], false)
    expect(draw(a, q, 'a')).toBe('•v ^• =')
  })

  it('rascunho: liga com a chamada de cima e não tem faixa; o texto chegando já abre com a vazada', () => {
    const a: BlockKind[] = ['tool']
    const d1: BlockKind[] = ['text']
    const p1 = planRail([call('a', a), call('draft', d1, { draft: true, tools: false })], false)
    expect(draw(a, p1, 'a')).toBe('•v ┊')
    expect(draw(d1, p1, 'draft')).toBe('^○')
    // chegou uma tool no rascunho: a linha passa a seguir da vazada até a tool
    const d2: BlockKind[] = ['text', 'tool']
    const p2 = planRail([call('a', a), call('draft', d2, { draft: true })], false)
    expect(draw(d2, p2, 'draft')).toBe('^○v ^•')
    // 1ª chamada do turno ainda só com texto (sem tool no trecho): sem bolinha até a tool chegar
    const p3 = planRail([brk('u'), call('draft', d1, { draft: true, tools: false })], false)
    expect(draw(d1, p3, 'draft')).toBe('.')
  })

  it('mensagem sua no meio (fila) fecha o trecho: rodapé do fim antes dela', () => {
    const a: BlockKind[] = ['reasoning', 'tool']
    const p = planRail([call('a', a), brk('u2'), call('b', ['tool']), call('c', ['text'])], false)
    expect(draw(a, p, 'a')).toBe('•v ^• =')
    expect(draw(['tool'], p, 'b')).toBe('•v ┊')
    expect(draw(['text'], p, 'c')).toBe('^○ =')
  })

  it('chamada sem tools fecha o trecho mesmo sem nada entre ela e a próxima', () => {
    const p = planRail([call('a', ['text']), call('b', ['tool']), call('c', ['text'])], false)
    expect(p.get('a')!.after).toBe('end')
    expect(p.get('b')!.into).toBe(false)
  })

  it('dotOf e SOLO_RAIL: tool sempre cheia; fora de trecho com tools, só a tool tem bolinha', () => {
    expect(dotOf(['text', 'tool'], 1, false)).toBe('full')
    expect(dotOf(['text', 'tool'], 0, false)).toBe(null)
    expect(dotOf(['text', 'tool'], 0, true)).toBe('hollow')
    expect(dotOf(['reasoning', 'text'], 1, true)).toBe(null)
    const { lines, dashed } = callLines(['reasoning', 'text'], SOLO_RAIL)
    expect(lines.every((l) => !l.dot && !l.up && !l.down)).toBe(true)
    expect(dashed).toBe(false)
  })
})
