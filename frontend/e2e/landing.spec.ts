import { expect, test } from '@playwright/test'
import { mockGithub, mockQuery } from './helpers'

test('landing apresenta o app, downloads da última release e links', async ({ page }) => {
  await mockGithub(page)
  await page.goto('/')
  const h1 = page.getByRole('heading', { level: 1 })
  await expect(h1).toContainText('Claro por fora')
  await expect(h1).toContainText('Poderoso por dentro')
  for (const t of [
    'Ferramentas com aprovação',
    'Subagentes',
    'Ligue para o seu agente',
    'Use a assinatura que você já paga',
    'Conectores MCP',
    'Qualquer provedor',
    'Memória modular',
    'Skills',
    'Personas',
    'Pesquisa na web',
    'Agendamentos',
    'Tempo e lugares',
    'Arquivos ao lado',
    'Voz 100% local'
  ])
    await expect(page.getByRole('heading', { name: t, exact: true })).toBeVisible()
  // assinaturas: os três motores e a cota; o selo do hero leva até o cartão
  const subs = page.locator('#assinaturas')
  for (const n of ['Claude Code', 'ChatGPT', 'Antigravity'])
    await expect(subs.getByRole('heading', { name: n, exact: true })).toBeVisible()
  await expect(subs.getByRole('img', { name: /cota da assinatura/i })).toBeVisible()
  await expect(page.getByRole('link', { name: /assinatura do Claude, ChatGPT/ })).toHaveAttribute(
    'href',
    '#assinaturas'
  )
  const dl = page.locator('#download')
  await expect(dl.getByRole('link', { name: /Instalador/ })).toHaveAttribute(
    'href',
    /setup-x64\.exe$/
  )
  await expect(dl.getByRole('link', { name: /Apple Silicon/ })).toHaveAttribute(
    'href',
    /arm64\.dmg$/
  )
  await expect(dl.getByRole('link', { name: /^Intel/ })).toHaveAttribute('href', /x64\.dmg$/)
  await expect(dl.getByRole('link', { name: /AppImage/ })).toHaveAttribute('href', /\.AppImage$/)
  await expect(dl.getByRole('link', { name: /\.deb/ })).toHaveAttribute('href', /\.deb$/)
  await expect(dl.getByRole('link', { name: /pacman/ })).toHaveAttribute('href', /\.pacman$/)
  await expect(dl.getByRole('link', { name: /^\.tar\.gz/ })).toHaveAttribute('href', /\.tar\.gz$/)
  await expect(dl).toContainText('v0.6.0')
  // celular: só o aviso, sem link
  await expect(dl.getByRole('heading', { name: 'Android' })).toBeVisible()
  await expect(dl).toContainText('em breve')
  await expect(page.getByRole('link', { name: 'GitHub' }).first()).toHaveAttribute(
    'href',
    'https://github.com/ezenere/ClearChatDesktop'
  )
  // galeria de capturas (escuro e claro pela media query)
  await page.getByRole('tab', { name: /Questionário do agente/ }).click()
  await expect(page.getByRole('img', { name: /Questionário do agente/ })).toBeVisible()
  await page.getByRole('banner').getByRole('link', { name: 'Criar conta' }).click()
  await expect(page).toHaveURL(/\/signup$/)
})

test('o app ao vivo: o agente pede aprovação, você decide e ele termina', async ({ page }) => {
  await page.route('https://api.github.com/**', (r) => r.fulfill({ status: 503, body: '' }))
  await page.goto('/')
  const demo = page.getByRole('region', { name: /Demonstração/ })
  await demo.scrollIntoViewIfNeeded()
  await expect(demo.getByText('aguardando aprovação')).toBeVisible({ timeout: 20_000 })
  await demo.getByRole('button', { name: 'Não', exact: true }).click()
  await expect(demo.getByText('negada')).toBeVisible()
  await expect(demo.getByText(/não mexi no arquivo/)).toBeVisible({ timeout: 10_000 })
  // de novo, agora aprovando
  await demo.getByRole('button', { name: 'Ver de novo' }).click()
  await expect(demo.getByText('aguardando aprovação')).toBeVisible({ timeout: 20_000 })
  await demo.getByRole('button', { name: 'Sim', exact: true }).click()
  await expect(demo.getByText('13 testes passando.')).toBeVisible({ timeout: 10_000 })
  // um passo abre o resultado
  await demo
    .getByRole('button', { name: /Terminal/ })
    .first()
    .click()
  await expect(demo.getByText('12 passed, 1 failed')).toBeVisible()
})

test('GitHub fora do ar: links caem na página de releases', async ({ page }) => {
  await page.route('https://api.github.com/**', (r) => r.fulfill({ status: 503, body: '' }))
  await page.goto('/')
  await expect(page.locator('#download').getByRole('link', { name: /Instalador/ })).toHaveAttribute(
    'href',
    'https://github.com/ezenere/ClearChatDesktop/releases/latest'
  )
})

test('landing desligada: a raiz leva ao login', async ({ page }) => {
  await page.goto('/' + mockQuery({ landing: false }))
  await expect(page).toHaveURL(/\/login/)
  await expect(page.getByRole('heading', { name: /Entrar em/ })).toBeVisible()
})

test('cadastro fechado sem convite', async ({ page }) => {
  await page.goto('/signup' + mockQuery({ signup: false }))
  await expect(page.getByRole('heading', { name: 'Cadastro fechado' })).toBeVisible()
  await page.goto('/login')
  await expect(page.getByRole('link', { name: 'Criar conta' })).toHaveCount(0)
})
