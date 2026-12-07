import { describe, expect, it } from 'vitest'
import { captchaDoneUrl, NONCE_RE } from './captcha'
import { browserLabel } from './device'
import { formatBytes, maskSecret, modelLabel, savedModelName } from './format'
import { isInterruptMarker, modelSwitchIds } from './models'
import { safeNext } from './nav'
import { passwordStrength } from './password'
import { classifyAssets, detectOS, parseGithubRepo } from './releases'

describe('senha de criptografia', () => {
  it('política do contrato: ≥ 10 caracteres e diferente do e-mail', () => {
    expect(passwordStrength('curta').ok).toBe(false)
    expect(passwordStrength('ana@exemplo.com', 'ana@exemplo.com').ok).toBe(false)
    expect(passwordStrength('1234567890').ok).toBe(false)
    expect(passwordStrength('aaaaaaaaaaaa').ok).toBe(false)
    expect(passwordStrength('senha123456').score).toBeLessThanOrEqual(1)
    const good = passwordStrength('cavalo correto bateria grampo')
    expect(good.ok).toBe(true)
    expect(good.score).toBeGreaterThanOrEqual(3)
  })
})

describe('captcha do app', () => {
  it('URL de retorno com token e nonce no fragmento', () => {
    expect(captchaDoneUrl('https://x.com/cc', 'a.b+c', 'N0nce_-abcdefghijk')).toBe(
      'https://x.com/cc/captcha/done#token=a.b%2Bc&nonce=N0nce_-abcdefghijk'
    )
    expect(NONCE_RE.test('A'.repeat(15))).toBe(false)
    expect(NONCE_RE.test('A'.repeat(16))).toBe(true)
    expect(NONCE_RE.test('abc/def+ghijklmnop')).toBe(false)
  })
})

describe('utilitários', () => {
  it('safeNext só aceita caminhos internos', () => {
    expect(safeNext('/app/providers')).toBe('/app/providers')
    expect(safeNext('//evil.com')).toBe('/app')
    expect(safeNext('https://evil.com')).toBe('/app')
    expect(safeNext(null)).toBe('/app')
    expect(safeNext('/app/chats/abc?x=1#y')).toBe('/app/chats/abc?x=1#y')
    // o parser de URL descarta TAB/LF/CR: "/\t/host" viraria "//host"
    expect(safeNext('/\t/evil.com')).toBe('/app')
    expect(safeNext('/\n/evil.com')).toBe('/app')
    expect(safeNext('/\r/evil.com')).toBe('/app')
    expect(safeNext('/\u0000/evil.com')).toBe('/app')
    expect(safeNext('/ /evil.com')).toBe('/app')
    expect(safeNext('/\\evil.com')).toBe('/app')
    expect(safeNext('/app\u00a0x')).toBe('/app')
  })
  it('formatação', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1536)).toBe('1,5 KB')
    expect(maskSecret('sk-or-v1-abcdef123456')).toBe('sk-o••••••••3456')
  })
  it('navegador e sistema', () => {
    const ff = 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0'
    expect(browserLabel(ff)).toBe('Firefox no Linux')
    expect(detectOS(ff)).toBe('linux')
    expect(detectOS('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe('ios')
  })
  it('releases do GitHub', () => {
    expect(parseGithubRepo('https://github.com/ezenere/ClearChatDesktop/releases')).toEqual({
      owner: 'ezenere',
      repo: 'ClearChatDesktop'
    })
    expect(parseGithubRepo('https://exemplo.com/downloads')).toBeNull()
    const a = (name: string) => ({ name, browser_download_url: `u/${name}`, size: 1 })
    const r = classifyAssets(
      [
        'x.exe.blockmap',
        'ClearChat Setup 0.6.0.exe',
        'C-0.6.0-arm64.dmg',
        'C-0.6.0.dmg',
        'C.AppImage',
        'c_amd64.deb',
        'c.pacman',
        'c.tar.gz',
        'latest.yml'
      ].map(a)
    )
    expect(r.windows?.name).toBe('ClearChat Setup 0.6.0.exe')
    expect(r.macArm?.name).toBe('C-0.6.0-arm64.dmg')
    expect(r.macX64?.name).toBe('C-0.6.0.dmg')
    expect([r.appImage?.name, r.deb?.name, r.pacman?.name, r.tarGz?.name]).toEqual([
      'C.AppImage',
      'c_amd64.deb',
      'c.pacman',
      'c.tar.gz'
    ])
  })
})

describe('nome do modelo (protocolo 1.21.0)', () => {
  it('gravado > id sem o prefixo; nome igual ao id não conta', () => {
    expect(modelLabel('anthropic/claude-sonnet-5.5', 'Claude Sonnet 5.5')).toBe('Claude Sonnet 5.5')
    expect(modelLabel('anthropic/claude-sonnet-5.5')).toBe('claude-sonnet-5.5')
    expect(modelLabel('gpt-6', 'gpt-6', '  ')).toBe('gpt-6')
    expect(modelLabel(null)).toBe('')
  })
  it('o nome mais recente gravado para aquele model', () => {
    const msg = (model: string, modelName?: string) => ({ plain: { meta: { model, modelName } } })
    const list = [msg('a/x', 'Velho'), msg('a/y', 'Outro'), msg('a/x', 'Novo'), msg('a/x')]
    expect(savedModelName(list, 'a/x')).toBe('Novo')
    expect(savedModelName(list, 'a/z')).toBeNull()
    expect(savedModelName(list, null)).toBeNull()
  })
})

describe('troca de modelo e marcador da interrupção (protocolo 1.21.0)', () => {
  type P = import('../data/schemas').MessagePlain
  const ans = (meta: P['meta'], content: string | null = 'oi'): P =>
    ({
      sv: 1,
      sessionId: 's',
      seq: 1,
      message: { role: 'assistant', content },
      meta,
      createdAt: 0
    }) as P
  const user: P = {
    sv: 1,
    sessionId: 's',
    seq: 1,
    message: { role: 'user', content: 'x' },
    meta: {},
    createdAt: 0
  }
  it('separador só onde o par muda; o marcador e as só de exibição não contam', () => {
    const path = [
      { id: 'u1', plain: user },
      {
        id: 'a1',
        plain: ans({ model: 'claude-haiku', modelName: 'Haiku', providerName: 'Claude Code' })
      },
      // id resolvido diferente, mesmo nome: não é troca
      {
        id: 'a2',
        plain: ans({ model: 'claude-haiku-2026', modelName: 'Haiku', providerName: 'Claude Code' })
      },
      {
        id: 'm',
        plain: ans({ model: 'x', kind: 'interrupt-notice', interrupted: true }, '[aviso]')
      },
      { id: 'e', plain: ans({ model: 'y', kind: 'error' }) },
      { id: 'a3', plain: ans({ model: 'gpt', providerName: 'OpenRouter' }) },
      // provedor só conta quando os dois têm
      { id: 'a4', plain: ans({ model: 'gpt' }) }
    ]
    expect([...modelSwitchIds(path)]).toEqual(['a3'])
    expect(isInterruptMarker(path[3].plain)).toBe(true)
    expect(isInterruptMarker(path[1].plain)).toBe(false)
  })
})
