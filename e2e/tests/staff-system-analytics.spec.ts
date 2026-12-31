import { expect } from '@playwright/test'
import { adminUrl } from '../support/env'
import { branchPage } from '../support/staff'
import { test } from '../support/test'

test('data and system exposes metrics, journal, raw logs and errors', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${adminUrl}/staff/diagnostics`)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  const navigation = page.locator('#staff-context-navigation #data-system-navigation')

  for (const path of ['/staff/logs/errors', '/staff/logs', '/staff/logs/raw', '/staff/diagnostics']) {
    const link = navigation.locator(`a[href="${path}"]`)
    await expect(link).toHaveCount(1)
    await link.click()
    await expect(page).toHaveURL(`${adminUrl}${path}`)
    await expect(navigation.locator(`a[href="${path}"]`)).toHaveAttribute('aria-current', 'page')
  }

  await page.setViewportSize({ width: 390, height: 844 })
  const errorLink = navigation.locator('a[href="/staff/logs/errors"]')
  await expect(errorLink).toHaveCount(1)
  await errorLink.click()
  await expect(page).toHaveURL(`${adminUrl}/staff/logs/errors`)
  await expect(errorLink).toHaveAttribute('aria-current', 'page')
})

test('Frontpad is a CRM provider within integrations without a duplicate settings item', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 1440, height: 900 })
  await branchPage(page, 'integrations')
  await expect(page.locator('#settings-nav-frontpad, #sidebar-settings-nav-frontpad')).toHaveCount(0)
  const frontpad = page.locator('main a[href="/staff/b/e2e/integrations/frontpad"]')
  await expect(frontpad).toHaveCount(1)
  await frontpad.click()
  await expect(page).toHaveURL(`${adminUrl}/staff/b/e2e/integrations/frontpad`)
  await expect(page.locator('#sidebar-settings-nav-branches')).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('#settings-nav-frontpad, #sidebar-settings-nav-frontpad')).toHaveCount(0)
})

test('branch analytics opens franchise comparison with the same period and no branch restriction', async ({ staff }) => {
  const page = await staff('e2e_admin')
  const branchReport = 'statistics?tab=sales&period=custom&from=2026-11-01&to=2026-11-14'
  await page.setViewportSize({ width: 1440, height: 900 })
  await branchPage(page, branchReport)
  const franchise = page.locator("#statistics-sales-detail a[href^='/staff/network/comparison?']")
  await expect(franchise).toHaveCount(1)
  const target = new URL((await franchise.getAttribute('href'))!, adminUrl)
  expect(target.pathname).toBe('/staff/network/comparison')
  expect(target.searchParams.get('period')).toBe('custom')
  expect(target.searchParams.get('from')).toBe('2026-11-01')
  expect(target.searchParams.get('to')).toBe('2026-11-14')
  expect(target.searchParams.has('branch_id')).toBe(false)
  expect(target.searchParams.has('branch_ids')).toBe(false)
  await franchise.click()
  await expect(page).toHaveURL(url => url.pathname === '/staff/network' && url.searchParams.get('branches') === 'compare')
  await expect(page.locator('#staff-header-page-title')).toContainText('Обзор сети')
  await expect(page.locator('#header-branch summary')).toContainText('E2E')
  await expect(page.locator('#network-comparison-panel')).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  await branchPage(page, branchReport)
  await page.locator("#statistics-sales-detail a[href^='/staff/network/comparison?']").click()
  await expect(page).toHaveURL(url => url.pathname === '/staff/network' && url.searchParams.get('branches') === 'compare')
  await expect(page.locator('#staff-header-page-title')).toContainText('Обзор сети')
  await expect(page.locator('#header-branch summary')).toContainText('E2E')
  await expect(page.locator('#network-comparison-panel')).toBeVisible()
})

test('network overview compares two branches without changing the working branch', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 1440, height: 900 })
  await branchPage(page, 'dashboard')
  await page.goto(`${adminUrl}/staff/network`)
  await page.locator('[data-phx-main].phx-connected').waitFor()

  await expect(page.locator('#sidebar-overview-network')).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('#network-overview-tabs')).toHaveCount(0)
  await expect(page.locator('#header-branch summary')).toContainText('E2E')
  const headerAction = page.locator('#staff-header-page-actions #network-compare-button')
  await expect(headerAction).toBeVisible()
  await expect(page.locator('main #network-compare-button')).toHaveCount(0)
  const titleBox = await page.locator('#staff-header-page-title').boundingBox()
  const actionBox = await headerAction.boundingBox()
  expect(titleBox).not.toBeNull()
  expect(actionBox).not.toBeNull()
  expect(actionBox!.x).toBeGreaterThan(titleBox!.x + titleBox!.width)
  await expect(page.locator('#statistics-filter')).toBeVisible()
  for (const label of ['Все филиалы', 'Часовой пояс', 'Обновлено']) {
    await expect(page.locator('#staff-page-header')).not.toContainText(label)
  }
  await expect(page.locator('#statistics-sales-detail')).not.toContainText('Завершённые заказы учитываются по дате создания в часовом поясе сети')
  for (const id of [
    'network-products-detail',
    'network-categories-detail',
    'network-branches-detail',
    'network-sales-breakdown',
    'statistics-chart-revenue-data',
  ]) {
    const detail = page.locator(`#${id}`)
    const summary = detail.locator(':scope > summary')
    const chevron = summary.locator('.staff-disclosure-chevron')
    await expect(summary).toHaveCSS('list-style-type', 'none')
    await expect(chevron).toBeVisible()
    const summaryBox = await summary.boundingBox()
    const chevronBox = await chevron.boundingBox()
    expect(summaryBox).not.toBeNull()
    expect(chevronBox).not.toBeNull()
    expect(chevronBox!.x).toBeGreaterThan(summaryBox!.x + summaryBox!.width / 2)
    await summary.click()
    await expect(detail).toHaveAttribute('open', '')
  }
  await expect(page.getByRole('heading', { name: 'Топ-5 товаров' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Топ-5 категорий' })).toHaveCount(0)
  await headerAction.click()
  await expect(page.locator('#network-comparison-panel')).toBeVisible()
  await expect(page.locator('#network-compare-left')).toBeVisible()
  await expect(page.locator('#network-compare-right')).toBeVisible()
  const choices = await page.locator('#network-compare-left option[value]:not([value=""])')
    .evaluateAll(options => options.map(option => (option as HTMLOptionElement).value))
  expect(choices.length).toBeGreaterThanOrEqual(2)
  await page.locator('#network-compare-left').selectOption(choices[0])
  await page.locator('#network-compare-right').selectOption(choices[1])
  await expect(page.locator('#network-comparison-results')).toBeVisible()
  expect(await page.locator('#network-compare-left').inputValue())
    .not.toBe(await page.locator('#network-compare-right').inputValue())
  await expect(page.locator('#header-branch summary')).toContainText('E2E')
})

test('network header controls keep their size and palette on desktop and mobile', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await branchPage(page, 'dashboard')
  await page.goto(`${adminUrl}/staff/network`)
  await page.locator('[data-phx-main].phx-connected').waitFor()

  const compare = page.locator('#staff-header-page-actions #network-compare-button')
  const toggle = page.locator('#header-sidebar-toggle')
  const icon = toggle.locator('svg[data-lucide="panel-left"]')

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 })
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate(value => { document.documentElement.dataset.theme = value }, theme)
      const palette = theme === 'light'
        ? { surface: 'rgb(255, 255, 255)', border: 'rgb(222, 222, 227)', ink: 'rgb(101, 101, 110)' }
        : { surface: 'rgb(35, 35, 39)', border: 'rgb(64, 64, 71)', ink: 'rgb(182, 180, 189)' }

      await expect(compare).toBeVisible()
      await expect(compare).toHaveClass(/\bstaff-button-primary\b/)
      await expect(compare).toHaveCSS('background-color', 'rgb(72, 72, 72)')
      await expect(compare).toHaveCSS('color', 'rgb(255, 255, 255)')
      await expect(compare).toHaveCSS('font-size', '14px')
      await expect(compare).toHaveCSS('font-weight', '580')
      await expect(compare).toHaveCSS('border-radius', '8px')
      expect((await compare.boundingBox())?.height).toBe(36)

      await expect(toggle).toBeVisible()
      expect((await toggle.boundingBox())?.width).toBe(36)
      expect((await toggle.boundingBox())?.height).toBe(36)
      await expect(toggle).toHaveCSS('background-color', palette.surface)
      await expect(toggle).toHaveCSS('border-top-color', palette.border)
      await expect(toggle).toHaveCSS('border-radius', '8px')
      await expect(icon).toBeVisible()
      await expect(icon).toHaveCSS('stroke-width', '1.7px')
      await expect(icon).toHaveCSS('width', '22px')
      await expect(icon).toHaveCSS('height', '22px')
      await expect(icon).toHaveCSS('color', palette.ink)
    }
  }
})
