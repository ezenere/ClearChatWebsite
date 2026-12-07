// Renderização (SSR, sem DOM) das marcas de voz e dos marcadores de chamada (§4.3.8, 1.5.0).
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Change } from '../api/types'
import type { Entry } from '../data/repo'
import type { ApiMessage, MessageMeta, MessagePlain } from '../data/schemas'
import { MessageList } from './MessageList'

let n = 0
function entry(
  message: ApiMessage,
  meta: MessageMeta = {},
  createdAt = 1_700_000_000_000
): Entry<MessagePlain> {
  n++
  const change: Change = {
    seq: n,
    type: 'message',
    id: `m${n}`,
    scope: 'c1',
    rev: 1,
    deleted: false,
    size: 10,
    blobs: [],
    device_id: 'd1',
    updated_at: new Date(0).toISOString()
  }
  return {
    change,
    plain: { sv: 1, sessionId: 's1', seq: n, message, meta, createdAt }
  }
}

const render = (messages: Entry<MessagePlain>[]) =>
  renderToStaticMarkup(createElement(MessageList, { messages }))

describe('MessageList: chamada de voz', () => {
  it('marcadores viram linhas divisórias (de meta.voiceCall, com o texto como reserva)', () => {
    const html = render([
      entry(
        { role: 'assistant', content: 'Chamada de voz iniciada' },
        {
          synthetic: true,
          // codificação do registro (§4.3.8): 'memory-extraction' + voiceCall, sem memoryExtraction
          kind: 'memory-extraction',
          voiceCall: { callId: 'c', phase: 'start', startedAt: 1_700_000_000_000 }
        }
      ),
      entry(
        { role: 'assistant', content: 'Chamada encerrada · 1 min · por você' },
        {
          synthetic: true,
          kind: 'voice-call',
          voiceCall: {
            callId: 'c',
            phase: 'end',
            startedAt: 1,
            durationMs: 252_000,
            endedBy: 'agent',
            usage: {
              turns: 1,
              userSpeechMs: 0,
              stt: {
                mode: 'local',
                apiRequests: 0,
                apiAudioMs: 0,
                localRequests: 2,
                costedRequests: 0
              },
              tts: { backend: 'api', chars: 10, audioMs: 0, cost: 0.003 },
              llm: { calls: 1, cost: 0.001, costed: 1 }
            }
          }
        }
      ),
      entry(
        { role: 'assistant', content: 'Texto do conteúdo' },
        { synthetic: true, kind: 'voice-call', voiceCall: 'lixo' }
      )
    ])
    expect(html.match(/data-testid="voice-call-marker"/g)).toHaveLength(3)
    expect(html).toMatch(/Chamada de voz iniciada · \d{2}:\d{2}/)
    expect(html).toContain('Chamada encerrada · 4 min 12 s · pelo agente · US$ 0,0040')
    expect(html).toContain('title="Turnos de voz: 1')
    expect(html).toContain('Texto do conteúdo')
    // não renderiza o conteúdo como resposta (markdown)
    expect(html).not.toContain('class="md"')
  })

  it('fala da chamada em itálico com microfone (usuário) e alto-falante (assistente)', () => {
    const html = render([
      entry(
        { role: 'user', content: 'Oi, tudo bem?' },
        { voice: { source: 'call', callId: 'c', durationMs: 3_240 } }
      ),
      entry(
        { role: 'assistant', content: 'Tudo ótimo!' },
        { voice: { source: 'call', callId: 'c', spoken: 'partial' } }
      )
    ])
    expect(html).toMatch(/<p class="[^"]*italic[^"]*">Oi, tudo bem\?<\/p>/)
    expect(html).toContain('<div class="italic"><div class="md">')
    expect(html).toContain('title="Falado na chamada de voz · 3,2 s"')
    expect(html).toContain('title="Resposta falada na chamada (em parte)"')
    expect(html).toContain('lucide-mic')
    expect(html).toContain('lucide-volume-2')
  })

  it('ditado: sem itálico, só o microfone', () => {
    const html = render([
      entry({ role: 'user', content: 'Texto ditado' }, { voice: { source: 'dictation' } })
    ])
    expect(html).not.toContain('italic')
    expect(html).toContain('title="Ditado por voz"')
  })

  it('marcador de chamada não entra no trilho nem vira resposta', () => {
    const html = render([
      entry(
        { role: 'assistant', content: 'Chamada de voz iniciada' },
        { synthetic: true, kind: 'voice-call', voiceCall: { callId: 'c', phase: 'start' } }
      )
    ])
    expect(html).not.toContain('call-foot')
    expect(html).not.toContain('class="ri"')
  })

  it('meta.voice inválido é ignorado sem quebrar', () => {
    const html = render([
      entry({ role: 'user', content: 'Normal' }, { voice: 'call' }),
      entry({ role: 'assistant', content: 'Resposta' }, { voice: { source: 42 } })
    ])
    expect(html).not.toContain('voice-mark')
    expect(html).not.toContain('italic')
    expect(html).toContain('Normal')
  })
})

/** Sequência dos blocos do trilho na ordem da tela: `tipo[:bolinha]` e as faixas/rodapés. */
function railSeq(html: string): string[] {
  const out: string[] = []
  const re =
    /<div class="ri"( data-kind="(\w+)")?( data-dot="true")?( data-hollow="true")?( data-up="true")?( data-down="true")?|data-testid="(call-gap|call-foot)"( data-dashed="true")?/g
  for (const m of html.matchAll(re)) {
    if (m[7]) out.push(m[7] === 'call-gap' ? (m[8] ? 'gap┊' : 'gap') : 'foot')
    else out.push(`${m[2]}${m[3] ? (m[4] ? ':○' : ':•') : ''}${m[5] ? '^' : ''}${m[6] ? 'v' : ''}`)
  }
  return out
}

describe('MessageList: trilho do agente', () => {
  const tool = (id: string, name: string, args: object) => ({
    id,
    type: 'function' as const,
    function: { name, arguments: JSON.stringify(args) }
  })

  it('turno com tools: bolinhas, linha da 1ª à última, faixa tracejada e resposta final sem linha', () => {
    const html = render([
      entry({ role: 'user', content: 'Roda os testes' }),
      entry(
        {
          role: 'assistant',
          reasoning: 'Vou rodar.',
          content: 'Rodando os testes.',
          tool_calls: [tool('t1', 'shell', { command: 'npm test' }), tool('t2', 'read_file', {})]
        },
        {
          model: 'anthropic/claude-sonnet-4.5',
          usage: { promptTokens: 2100, completionTokens: 240, cost: 0.0123 },
          durationMs: 4200
        }
      ),
      entry({ role: 'tool', tool_call_id: 't1', content: '26 passando' }, { toolStatus: 'ok' }),
      entry({ role: 'tool', tool_call_id: 't2', content: 'ENOENT' }, { toolStatus: 'error' }),
      entry({ role: 'assistant', content: 'Tudo certo.' })
    ])
    expect(railSeq(html)).toEqual([
      'reasoning:•v',
      'text^v',
      'tool:•^v',
      'tool:•^v',
      'gap┊',
      'text:○^',
      'foot'
    ])
    // a bolinha da tool diz o estado; o resultado vai dentro do passo (não vira linha própria)
    expect(html).toContain('data-step-status="ok"')
    expect(html).toContain('data-step-status="error"')
    expect(html).toContain('aria-label="erro"')
    expect(html).not.toContain('Resultado de ferramenta')
    // informações da chamada de cima na faixa (modelo · tokens · custo · tempo) e a hora sempre
    expect(html).toContain('anthropic/claude-sonnet-4.5')
    expect(html).toContain('2,1k in · 240 out')
    expect(html).toContain('US$ 0,0123')
    expect(html).toContain('4,2 s')
    expect(html.match(/<time /g)).toHaveLength(3)
  })

  it('sem tool nenhuma: raciocínio e resposta sem bolinha nem linha, só o rodapé', () => {
    const html = render([
      entry({ role: 'user', content: 'Oi' }),
      entry(
        { role: 'assistant', reasoning: 'Cumprimentar.', content: 'Olá!' },
        { reasoningMs: 2000 }
      )
    ])
    expect(railSeq(html)).toEqual(['reasoning', 'text', 'foot'])
    expect(html).not.toContain('rail-dot')
    expect(html).toContain('Raciocínio<span class="text-faint tabular-nums"> · 2 s</span>')
  })

  it('erro no meio fecha o trecho: rodapé antes dele, a resposta depois começa um trecho sem tools', () => {
    const html = render([
      entry({ role: 'assistant', content: null, tool_calls: [tool('t1', 'shell', {})] }),
      entry({ role: 'tool', tool_call_id: 't1', content: 'ok' }),
      entry({ role: 'assistant', content: 'HTTP 500' }, { synthetic: true, kind: 'error' }),
      entry({ role: 'assistant', content: 'De novo.' })
    ])
    expect(railSeq(html)).toEqual(['tool:•', 'foot', 'text', 'foot'])
    expect(html).toContain('alert alert-danger')
  })

  it('virada do dia no meio do trecho: o separador espera o fim dele (não corta o trilho)', () => {
    const day = 86_400_000
    const t0 = new Date(2026, 0, 10, 23, 58).getTime()
    const html = render([
      entry({ role: 'user', content: 'Roda' }, {}, t0),
      entry({ role: 'assistant', content: null, tool_calls: [tool('t1', 'shell', {})] }, {}, t0),
      entry({ role: 'tool', tool_call_id: 't1', content: 'ok' }, {}, t0 + 60_000),
      entry({ role: 'assistant', content: 'Pronto.' }, {}, t0 + 3 * 60_000),
      entry({ role: 'user', content: 'Valeu' }, {}, t0 + day)
    ])
    expect(railSeq(html)).toEqual(['tool:•v', 'gap┊', 'text:○^', 'foot'])
    // um separador no começo e um só antes da mensagem seguinte ao trecho
    expect(html.match(/class="day-sep"/g)).toHaveLength(2)
    expect(html.indexOf('Pronto.')).toBeLessThan(html.lastIndexOf('class="day-sep"'))
  })

  it('tool sem resultado: pendente (bolinha apagada) e "Sem resultado registrado." ao abrir', () => {
    const html = render([
      entry({ role: 'assistant', content: 'Vou ver.', tool_calls: [tool('t1', 'web_search', {})] })
    ])
    expect(railSeq(html)).toEqual(['text:○v', 'tool:•^', 'foot'])
    expect(html).toContain('data-status="pending"')
  })
})
