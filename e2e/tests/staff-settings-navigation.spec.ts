import { expect, type Page } from '@playwright/test'
import { adminUrl } from '../support/env'
import { branchPage } from '../support/staff'
import { test } from '../support/test'

const settings = [
  { query: 'фронтпад', id: 'frontpad', path: '/staff/b/e2e/integrations/frontpad', scope: 'E2E' },
  { query: 'зоны', id: 'delivery_settings', path: '/staff/b/e2e/delivery', scope: 'E2E' },
  { query: 'график', id: 'branch_settings', path: '/staff/branches/e2e/edit', scope: 'E2E' },
  { query: 'авторизация', id: 'checkout_sign_in', path: '/staff/franchise/auth', scope: 'Сеть' },
  { query: 'ввод адреса', id: 'address_selection', path: '/staff/b/e2e/delivery/address', scope: 'E2E' },
  { query: 'эквайринг', id: 'payment_methods', path: '/staff/b/e2e/finance/payments', scope: 'E2E' },
  { query: 'бренд', id: 'franchise', path: '/staff/franchise', scope: 'Сеть' },
  { query: 'бонусы', id: 'loyalty', path: '/staff/marketing/bonuses?branch=e2e', scope: 'E2E' },
  { query: 'права', id: 'roles', path: '/staff/roles', scope: 'Сеть' },
]

async function searchFor(page: Page, query: string) {
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.locator('#command-palette')
  await expect(palette).toBeVisible()
  await palette.getByRole('combobox').fill(query)
  return palette
}

test('weekly schedule persists a day off and restores its opening times', async ({ staff }) => {
  const page = await staff('e2e_admin')
  const url = `${adminUrl}/staff/branches/e2e/edit/hours`
  await page.goto(url)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  const enabled = page.locator('input[type="checkbox"][name="branch_form[working_hours][monday][enabled]"]')
  const open = page.locator('input[name="branch_form[working_hours][monday][open]"]')
  const close = page.locator('input[name="branch_form[working_hours][monday][close]"]')
  const save = page.locator('#branch-form #branch-save')
  await expect(enabled).toBeChecked()
  const originalOpen = await open.inputValue()
  const originalClose = await close.inputValue()

  await enabled.uncheck()
  await save.click()
  await expect(page.locator('#flash-group')).toContainText(/сохран|saved/i)
  await page.goto(url)
  await expect(enabled).not.toBeChecked()
  await expect(open).toHaveValue(originalOpen)
  await expect(close).toHaveValue(originalClose)
  await enabled.check()
  await save.click()
  await expect(page.locator('#flash-group')).toContainText(/сохран|saved/i)
  await page.goto(url)
  await expect(enabled).toBeChecked()
  await expect(open).toHaveValue(originalOpen)
  await expect(close).toHaveValue(originalClose)
})

test('setting aliases in search open canonical editors with the correct scope', async ({ staff }) => {
  const page = await staff('e2e_admin')
  for (const item of settings) {
    await branchPage(page, 'dashboard')
    const palette = await searchFor(page, item.query)
    const result = palette.locator(`[data-command-result="page-${item.id}"]`)
    await expect(result).toHaveAttribute('href', item.path)
    await result.click()
    await expect(page).toHaveURL(`${adminUrl}${item.path}`)
    if (item.scope === 'E2E') {
      await expect(page.locator('#staff-header #header-branch summary')).toContainText(item.scope)
    } else {
      await expect(page.locator('#staff-header #header-branch summary')).toContainText('E2E Board')
      await expect(page.locator('#sidebar-overview-network')).toBeVisible()
    }
    await expect(page.locator('#staff-header h1#staff-header-page-title')).toBeVisible()
    await expect(page.locator('#staff-header h1, main h1:visible')).toHaveCount(1)
    await expect(page.locator('#settings-navigation [aria-current="page"], #staff-section-navigation [aria-current="page"]')).toHaveCount(1)
  }
})

test('keyboard search opens the selected authorized result', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await branchPage(page, 'dashboard')
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.locator('#command-palette')
  const input = palette.getByRole('combobox')
  await expect(input).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(input).toHaveAttribute('aria-activedescendant', /.+/)
  await input.fill('фронтпад')
  const frontpad = palette.locator('[data-command-result="page-frontpad"]')
  await expect(frontpad).toBeVisible()
  await expect(frontpad).toHaveAttribute('aria-selected', 'true')
  await input.press('Enter')
  await expect(page).toHaveURL(`${adminUrl}/staff/b/e2e/integrations/frontpad`)
})

test('settings menu and search resolve through the same destinations', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.goto(`${adminUrl}/staff/settings`)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await expect(page.locator('#sidebar-settings-navigation')).toBeVisible()
  await expect(page.locator('#settings-home-system')).toBeVisible()
  await expect(page.locator('#settings-home-branches')).toBeVisible()
  for (const { id, query } of settings.filter((item) => item.id === 'franchise')) {
    const menuLink = page.locator(`#sidebar-settings-nav-${id}`)
    await expect(menuLink).toBeVisible()
    const href = await menuLink.getAttribute('href')
    const palette = await searchFor(page, query)
    await expect(palette.locator(`[data-command-result="page-${id}"]`)).toHaveAttribute('href', href!)
    await page.keyboard.press('Escape')
  }
})

test('network pages retain the selected working branch', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await branchPage(page, 'dashboard')
  await expect(page.locator('#staff-header #header-branch')).toContainText('E2E')
  await page.goto(`${adminUrl}/staff/franchise/brand`)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await expect(page.locator('#staff-header #header-branch')).toContainText('E2E')
  await page.reload()
  await expect(page.locator('#staff-header #header-branch')).toContainText('E2E')
  await page.goto(`${adminUrl}/staff/network`)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await expect(page.locator('#staff-header #header-branch')).toContainText('E2E')
  await expect(page.locator('#sidebar-overview-network')).toHaveAttribute('data-active', 'true')
  await expect(page.locator('#network-compare-button')).toBeVisible()
  await expect(page.locator('#network-overview-tabs')).toHaveCount(0)
})

test('selected nonfirst branch stays active across global pages and network overview', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await branchPage(page, 'dashboard')
  await page.locator('#header-branch summary').click()
  await page.locator('#header-branch-menu [data-branch-option="E2E Board"]').click()
  await expect(page).toHaveURL(/\/staff\/b\/e2e-board\/dashboard$/)

  for (const path of ['/staff/roles', '/staff/settings', '/staff/network']) {
    await page.goto(`${adminUrl}${path}`)
    await page.locator('[data-phx-main].phx-connected').waitFor()
    await expect(page.locator('#header-branch summary')).toContainText('E2E Board')
    await expect(page.locator('#nav-section-main a[href="/staff/b/e2e-board/products"]')).toHaveCount(1)
    await page.keyboard.press('ControlOrMeta+k')
    await page.locator('#command-palette').getByRole('combobox').fill('Товары')
    await expect(page.locator('[data-command-result="page-products"]'))
      .toHaveAttribute('href', '/staff/b/e2e-board/products')
    await page.keyboard.press('Escape')
  }

  await expect(page.locator('#network-sales-branches')).toContainText('E2E')
  for (const [legacy, target] of [
    ['/staff/dashboard', '/staff/b/e2e-board/dashboard'],
    ['/staff/statistics', '/staff/b/e2e-board/statistics'],
  ]) {
    await page.goto(`${adminUrl}${legacy}`)
    await expect(page).toHaveURL(`${adminUrl}${target}`)
  }
  await page.locator('#header-branch summary').click()
  await page.locator('#header-branch-menu [data-branch-option="E2E"]').click()
  await expect(page).toHaveURL(/\/staff\/b\/e2e\/statistics$/)
})

test('network scope selection in one tab does not change another tab', async ({ staff }) => {
  const branchTab = await staff('e2e_admin')
  await branchPage(branchTab, 'dashboard')
  const otherTab = await branchTab.context().newPage()
  await otherTab.goto(`${adminUrl}/staff/b/e2e/dashboard`)
  await otherTab.locator('[data-phx-main].phx-connected').waitFor()
  await expect(otherTab.locator('#staff-header #header-branch')).toContainText('E2E')

  await branchTab.locator('#header-branch summary').click()
  await branchTab.locator('#header-branch-menu [data-branch-option="E2E Board"]').click()
  await expect(branchTab.locator('#staff-header #header-branch')).toContainText('E2E Board')
  await expect(otherTab.locator('#staff-header #header-branch')).toContainText('E2E')
  await otherTab.reload()
  await expect(otherTab.locator('#staff-header #header-branch')).toContainText('E2E')
})

test('settings use the existing desktop sidebar and a mobile navigation row', async ({ staff }) => {
  const page = await staff('e2e_admin')
  const paths = [
    '/staff/settings?branch=e2e',
    '/staff/franchise/brand',
    '/staff/branches/e2e/edit',
    '/staff/branches/e2e/edit/hours',
    '/staff/b/e2e/delivery',
    '/staff/b/e2e/integrations',
  ]

  await page.setViewportSize({ width: 1920, height: 1080 })
  let expectedLinks: { id: string; href: string }[] | undefined

  for (const path of paths) {
    await page.goto(`${adminUrl}${path}`)
    await page.locator('[data-phx-main].phx-connected').waitFor()
    const nav = page.locator('#sidebar-settings-navigation')
    await expect(nav).toHaveCount(1)
    await expect(page.locator('#staff-section-navigation')).toHaveCount(0)
    const topNav = page.locator('#staff-context-navigation #settings-navigation')
    await expect(topNav).toBeHidden()
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1)

    const links = await nav.locator('a').evaluateAll(anchors =>
      anchors.map(anchor => ({ id: anchor.id, href: anchor.getAttribute('href') ?? '' })),
    )
    const box = await nav.boundingBox()
    const content = await page.locator('#settings-center').boundingBox()
    const sidebar = await page.locator('#main-sidebar').boundingBox()
    const main = page.locator('.staff-shell-content > main')
    const mainBox = await main.boundingBox()
    const mainPadding = await main.evaluate(element => parseFloat(getComputedStyle(element).paddingLeft))
    expect(box).not.toBeNull()
    expect(content).not.toBeNull()
    expect(sidebar).not.toBeNull()
    expect(mainBox).not.toBeNull()
    expect(mainPadding).toBe(24)
    expect(mainBox!.x - (sidebar!.x + sidebar!.width)).toBeCloseTo(8, 0)
    expect(content!.x).toBeCloseTo(mainBox!.x + mainPadding, 0)
    await expect(page.locator('#staff-header')).toBeVisible()
    expect(content!.x + content!.width).toBeGreaterThan(1850)
    if (expectedLinks) {
      expect(links.map(link => link.id)).toEqual(expectedLinks.map(link => link.id))
      if (path === '/staff/franchise/brand') {
        const productsHref = await page.locator('#nav-section-main a[href$="/products"]').getAttribute('href')
        const workingBranch = productsHref?.match(/^\/staff\/b\/([^/]+)\/products$/)?.[1]
        expect(workingBranch).toBeTruthy()
        for (let index = 0; index < links.length; index++) {
          const original = expectedLinks[index]
          if (original.href.startsWith('/staff/b/') || /^\/staff\/branches\/[^/]+\/edit/.test(original.href)) {
            expect(links[index].href).toBe(original.href.split('?')[0])
          } else if (/^\/staff\/settings(?:\/[^?]+)?\?branch=/.test(original.href)) {
            expect(links[index].href).toBe(`${original.href.split('?')[0]}?branch=${workingBranch}`)
          } else expect(links[index].href).toBe(original.href)
        }
      } else expect(links).toEqual(expectedLinks)
    } else expectedLinks = links
    expect(sidebar!.x).toBe(8)
    expect(sidebar!.width).toBe(240)
    expect(mainBox!.x).toBe(256)
    expect(box!.x).toBeGreaterThanOrEqual(sidebar!.x)
    expect(box!.x + box!.width).toBeLessThanOrEqual(sidebar!.x + sidebar!.width)

    const header = await page.locator('#staff-header').boundingBox()
    const summary = await page.locator('#staff-header #header-branch summary').boundingBox()
    expect(header).not.toBeNull()
    expect(summary).not.toBeNull()
    expect(header!.x).toBe(256)
    expect(summary!.x - sidebar!.x).toBe(8)
    expect(sidebar!.x + sidebar!.width - summary!.x - summary!.width).toBe(8)
    expect(summary!.y).toBeGreaterThanOrEqual(sidebar!.y)
    expect(summary!.y + summary!.height).toBeLessThanOrEqual(sidebar!.y + sidebar!.height)
  }

  await page.setViewportSize({ width: 390, height: 844 })
  for (const path of paths) {
    await page.goto(`${adminUrl}${path}`)
    await page.locator('[data-phx-main].phx-connected').waitFor()
    const upper = page.locator('#staff-context-navigation #settings-navigation')
    const picker = page.locator('.staff-header-title-wrap .staff-header-title-picker')
    if (await picker.count()) {
      await expect(picker.locator('summary')).toBeVisible()
      await expect(upper).toHaveCount(0)
      await expect(page.locator('#staff-context-navigation .staff-header-inner-tabs')).toBeVisible()
    } else {
      await expect(upper).toBeVisible()
      await expect(upper.locator('[aria-current="page"]')).toHaveCount(1)
    }
    const header = await page.locator('#staff-header').boundingBox()
    const summary = await page.locator('#staff-header #header-branch summary').boundingBox()
    expect(header).not.toBeNull()
    expect(summary).not.toBeNull()
    expect(summary!.y).toBeGreaterThanOrEqual(header!.y)
    expect(summary!.y + summary!.height).toBeLessThanOrEqual(header!.y + header!.height / 2 + 2)
  }
})

test('network navigation keeps scoped commands on the working branch', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await branchPage(page, 'dashboard')
  await page.goto(`${adminUrl}/staff/network`)
  await page.locator('[data-phx-main].phx-connected').waitFor()

  await page.keyboard.press('ControlOrMeta+k')
  await page.locator('#command-palette').getByRole('combobox').fill('Товары')
  const productLink = page.locator('[data-command-result="page-products"]')
  await expect(productLink).toHaveAttribute('href', '/staff/b/e2e-board/products')
  await productLink.click()
  await expect(page).toHaveURL(`${adminUrl}/staff/b/e2e-board/products`)
  await page.goto(`${adminUrl}/staff/network`)
  await page.locator('[data-phx-main].phx-connected').waitFor()

  await page.keyboard.press('ControlOrMeta+k')
  await expect(page.locator('#command-palette')).toBeVisible()
  await page.locator('#command-palette').getByRole('combobox').fill('Новый заказ')
  const newOrder = page.locator('[data-command-result="page-orders_new"]')
  await expect(newOrder).toHaveAttribute('href', '/staff/b/e2e-board/orders/new')
  await newOrder.click()
  await expect(page).toHaveURL(`${adminUrl}/staff/b/e2e-board/orders/new`)
  await expect(page.locator('main #branch-select-page')).toHaveCount(0)

  await page.goto(`${adminUrl}/staff/franchise/brand`)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await expect(page.locator('#sidebar-settings-nav-branch_settings')).toHaveCount(0)
  await page.locator('#sidebar-settings-nav-branches').click()
  await expect(page).toHaveURL(`${adminUrl}/staff/branches`)
  await page.locator('#branch-settings-list a[href="/staff/branches/e2e-board/edit"]').click()
  await expect(page).toHaveURL(`${adminUrl}/staff/branches/e2e-board/edit`)
  await expect(page.locator('#sidebar-settings-nav-branches[aria-current="page"]')).toBeVisible()
  await expect(page.locator('#settings-nav-branches')).toHaveAttribute('href', '/staff/branches')
  await expect(page.locator('#settings-nav-branch_settings')).toHaveCount(0)
  await page.locator('#branch-section-hours').click()
  await expect(page).toHaveURL(`${adminUrl}/staff/branches/e2e-board/edit/hours`)
})

test('employees live after finance and outside settings', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 1440, height: 900 })
  await branchPage(page, 'dashboard')
  const groups = await page.locator('#nav-section-main details[id]').evaluateAll(elements => elements.map(element => element.id))
  expect(groups.indexOf('sidebar-group-employees')).toBe(groups.indexOf('sidebar-group-finance') + 1)
  await page.locator('#sidebar-group-employees-toggle').click()
  await page.locator('#sidebar-section-nav-employee').click()
  await expect(page).toHaveURL(/\/staff\/employee$/)
  await expect(page.locator('#sidebar-section-nav-employee')).toHaveAttribute('aria-current', 'page')
  await page.locator('#sidebar-section-nav-roles').click()
  await expect(page).toHaveURL(/\/staff\/roles$/)
  await expect(page.locator('#sidebar-section-nav-roles')).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('#sidebar-group-settings')).not.toHaveAttribute('open', '')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('#staff-section-navigation a[href="/staff/employee"]')).toBeVisible()
  await expect(page.locator('#staff-section-navigation a[href="/staff/roles"]')).toHaveAttribute('aria-current', 'page')
})

for (const width of [1440, 390]) {
  test(`data transfer opens snapshot directions at width ${width}`, async ({ staff }) => {
    const page = await staff('e2e_admin')
    await page.setViewportSize({ width, height: 900 })
    await page.goto(`${adminUrl}/staff/settings?branch=e2e`)
    await page.locator('[data-phx-main].phx-connected').waitFor()
    const prefix = width > 1000 ? 'sidebar-' : ''
    const nav = page.locator(`#${prefix}settings-navigation`)
    await expect(nav).toBeVisible()
    await expect(nav.locator(`#${prefix}settings-nav-franchise`)).toHaveAttribute('href', '/staff/franchise')
    await expect(nav.locator(`#${prefix}settings-nav-franchise`)).toHaveText('Сеть')
    for (const removed of ['brand', 'hours', 'delivery_zones', 'order_settings', 'loyalty_settings', 'team', 'roles_settings', 'delivery_settings', 'branch_settings']) {
      await expect(nav.locator(`#${prefix}settings-nav-${removed}`)).toHaveCount(0)
    }
    const group = page.locator(`#${prefix}settings-nav-system`)
    await group.click()
    const transfer = page.locator('#settings-home-data_transfer')
    await expect(transfer).toHaveAttribute('href', '/staff/settings/data-transfer?branch=e2e')
    await expect(nav.locator(`#${prefix}settings-nav-site_snapshot, #${prefix}settings-nav-instance_backup`)).toHaveCount(0)
    await transfer.click()
    await expect(page).toHaveURL(`${adminUrl}/staff/settings/data-transfer?branch=e2e`)
    await expect(page.locator('#data-system-action-data_transfer')).toHaveAttribute('aria-current', 'page')
    const title = page.locator('#staff-header h1#staff-header-page-title')
    await expect(title).toBeVisible()
    await expect(title).toHaveText('Перенос данных')
    await expect(page.locator('#staff-header h1, main h1')).toHaveCount(1)
    const branch = page.locator('#data-transfer-branch')
    const franchise = page.locator('#data-transfer-franchise')
    await expect(branch).toBeVisible()
    await expect(page.getByRole('row').filter({ has: branch })).toContainText('Слепок филиала')
    await expect(branch).toHaveAttribute('href', '/staff/branches/e2e/edit/snapshot')
    await expect(page.getByRole('row').filter({ has: franchise })).toContainText('Полный слепок инстанса')
    await expect(franchise).toHaveAttribute('href', '/staff/franchise/snapshot')
    await page.screenshot({ path: test.info().outputPath('data-transfer-page.png'), animations: 'disabled' })
    await branch.click()
    await expect(page).toHaveURL(/\/staff\/branches\/e2e\/edit\/snapshot$/)
    await expect(page.locator(`#${prefix}settings-nav-branches`)).toHaveAttribute('aria-current', 'page')
    if (width === 390) await page.locator('.staff-header-title-picker summary').click()
    await group.click()
    await transfer.click()
    await expect(branch).toBeVisible()
    await franchise.click()
    await expect(page).toHaveURL(/\/staff\/franchise\/snapshot$/)
    await expect(group).toHaveAttribute('aria-current', 'page')
  })
}

test('data transfer updates the branch snapshot destination across scoped and unscoped links', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.goto(`${adminUrl}/staff/settings/data-transfer?branch=e2e`)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await page.locator('#header-branch summary').click()
  await page.locator('#header-branch-menu a').filter({ hasText: 'E2E Board' }).click()
  await expect(page).toHaveURL(`${adminUrl}/staff/settings/data-transfer?branch=e2e-board`)
  await expect(page.locator('#data-transfer-branch')).toHaveAttribute('href', '/staff/branches/e2e-board/edit/snapshot')
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await expect(page.locator('#header-branch summary')).toHaveAttribute('aria-label', 'E2E Board')
  await page.goto(`${adminUrl}/staff/settings/data-transfer`)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await expect(page).toHaveURL(`${adminUrl}/staff/settings/data-transfer`)
  await expect(page.locator('#data-transfer-branch')).toHaveAttribute('href', '/staff/branches/e2e-board/edit/snapshot')
  await page.locator('#data-transfer-branch').click()
  await expect(page).toHaveURL(`${adminUrl}/staff/branches/e2e-board/edit/snapshot`)
  await page.locator('#header-branch summary').click()
  await page.locator('#header-branch-menu [data-branch-option="E2E"]').click()
  await expect(page.locator('#header-branch summary')).toContainText('E2E')
})

test('data transfer search keeps the working branch on global pages', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await branchPage(page, 'dashboard')
  let palette = await searchFor(page, 'Перенос данных')
  await expect(palette.locator('[data-command-result="page-data_transfer"]')).toHaveAttribute('href', '/staff/settings/data-transfer?branch=e2e')
  await page.keyboard.press('Escape')
  await page.goto(`${adminUrl}/staff/franchise`)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  palette = await searchFor(page, 'Перенос данных')
  await expect(palette.locator('[data-command-result="page-data_transfer"]')).toHaveAttribute('href', '/staff/settings/data-transfer?branch=e2e')
  await palette.locator('[data-command-result="page-data_transfer"]').click()
  await expect(page).toHaveURL(`${adminUrl}/staff/settings/data-transfer?branch=e2e`)
  await expect(page.locator('#data-transfer-branch')).toHaveAttribute('href', '/staff/branches/e2e/edit/snapshot')
})

test('franchise groups appearance and exposes full backup through data transfer', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.goto(`${adminUrl}/staff/franchise`)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  const appearance = page.locator('#franchise-appearance')
  await expect(appearance.getByRole('heading', { name: 'Внешний вид', exact: true })).toBeVisible()
  for (const section of ['brand', 'logo', 'images']) {
    await expect(appearance.locator(`#franchise-section-${section}`)).toHaveAttribute('href', `/staff/franchise/${section}`)
  }
  await expect(page.locator('#franchise-section-snapshot')).toHaveCount(0)
  await expect(page.locator('#sidebar-settings-nav-franchise')).toHaveAttribute('aria-current', 'page')
  await page.locator('#sidebar-settings-nav-system').click()
  await page.locator('#settings-home-data_transfer').click()
  await expect(page.locator('#data-transfer-franchise')).toBeVisible()
  await expect(page.locator('#data-transfer-franchise')).toHaveAttribute('href', '/staff/franchise/snapshot')
})

test('branch settings lead to the network editor for a shared integration permission', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.goto(`${adminUrl}/staff/settings?branch=e2e`)
  await page.locator('#settings-home-system').click()
  await page.locator('#settings-home-features').click()
  await expect(page).toHaveURL(`${adminUrl}/staff/settings/features?branch=e2e`)
  await expect(page.locator('#feature-toggle-integration_yookassa')).toHaveCount(0)
  await page.locator('#feature-network-integration_yookassa').click()
  await expect(page).toHaveURL(`${adminUrl}/staff/settings/features?feature=integration_yookassa`)
  await expect(page.locator('#staff-header #header-branch')).toContainText('E2E')
  await expect(page.locator('#feature-toggle-integration_yookassa')).toBeVisible()
  await expect(page.locator('[id^="feature-toggle-"]')).toHaveCount(1)
})
