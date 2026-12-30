import type { Page } from '@playwright/test'
import { expect, test } from '../support/test'
import { adminUrl, branchSlug } from '../support/env'
import { branchPage } from '../support/staff'

const sections = [
  { key: 'channels', title: 'Каналы продаж', route: `/staff/b/${branchSlug}/analytics/channels` },
  { key: 'sources', title: 'Источники', route: `/staff/b/${branchSlug}/analytics/sources` },
  { key: 'funnel', title: 'Воронка заказа', route: `/staff/b/${branchSlug}/analytics/funnel` },
  { key: 'customers', title: 'Покупатели', route: `/staff/b/${branchSlug}/analytics/customers` },
  { key: 'comparison', title: 'Сравнение филиалов', route: '/staff/network/comparison' },
]

async function selectE2eBranch(page: Page) {
  const branch = page.locator('#branch-select-table tbody').getByRole('row').filter({
    has: page.getByText('E2E', { exact: true }),
  })
  await branch.getByRole('link', { name: 'Перейти' }).click()
}

test('analytics sidebar opens sales, acquisition and buyers with report drilldowns', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 1440, height: 900 })
  await branchPage(page, 'products')
  const group = page.locator('#sidebar-group-analytics')
  const settingsSection = page.locator('#nav-section-main > ul + #nav-section-settings')
  const settings = settingsSection.locator('#sidebar-group-settings')
  await expect(settings).toBeVisible()
  await expect(settingsSection).toHaveCSS('border-top-width', '1px')
  const groups = await page.locator('#nav-section-main > ul:not(#nav-section-settings) > li > details[id]')
    .evaluateAll(elements => elements.map(element => element.id))
  expect(groups).toContain('sidebar-group-analytics')
  expect(groups).not.toContain('sidebar-group-network_reports')
  await expect(page.locator('#sidebar-overview-network')).toHaveCount(1)
  await expect(group).not.toHaveAttribute('open', '')
  await group.locator('summary').click()
  await expect(group.locator('a')).toHaveCount(3)
  const statistics = page.locator('#sidebar-section-nav-statistics')
  for (const { id, from } of [
    { id: 'statistics', from: `/staff/b/${branchSlug}/statistics` },
    { id: 'analytics_acquisition', from: `/staff/b/${branchSlug}/analytics/sources` },
    { id: 'analytics_customers', from: `/staff/b/${branchSlug}/analytics/customers` },
  ]) {
    const href = await page.locator(`#sidebar-section-nav-${id}`).getAttribute('href')
    expect(href).not.toBeNull()
    const chooser = new URL(href!, adminUrl)
    expect(chooser.pathname).toBe('/staff/branches/select')
    expect(chooser.searchParams.get('from')).toBe(from)
    expect(chooser.searchParams.get('return_to')).toBe(`/staff/b/${branchSlug}/products`)
  }
  await statistics.click()
  await expect(page.locator('main #branch-select-page')).toBeVisible()
  await selectE2eBranch(page)
  await expect(page).toHaveURL(`${adminUrl}/staff/b/${branchSlug}/statistics`)
  await expect(page.locator('#statistics-sales-detail')).toBeVisible()

  for (const section of sections) {
    if (section.key === 'channels' || section.key === 'comparison') {
      await expect(page.locator(`#statistics-sales-detail nav a[href^='${section.route}?']`)).toHaveCount(1)
    }
    await page.goto(`${adminUrl}${section.route}`)
    await page.locator('[data-phx-main].phx-connected').waitFor()
    if (section.key === 'comparison') {
      await expect(page.getByRole('heading', { level: 1, name: 'Обзор сети' })).toBeVisible()
      await expect(page.locator('#network-comparison-panel')).toBeVisible()
    } else {
      await expect(page.locator('main').getByRole('heading', { level: 2, name: section.title })).toBeVisible()
    }
    if (section.key !== 'comparison') await expect(page.locator('#statistics-report')).toBeVisible()
    await expect(page.locator('#analytics-placeholder')).toHaveCount(0)
    await branchPage(page, 'statistics')
    await expect(page.locator('#statistics-sales-detail')).toBeVisible()
  }

  await page.goto(`${adminUrl}/staff/statistics`)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await expect(page).toHaveURL(url => url.pathname === '/staff/network')
  await expect(page.getByRole('heading', { level: 1, name: 'Обзор сети' })).toBeVisible()
  await expect(page.locator('#sidebar-overview-network')).toHaveAttribute('href', '/staff/network')

  await page.goto(`${adminUrl}/staff/dashboard`)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await expect(page.getByRole('heading', { level: 1, name: 'Обзор сети' })).toBeVisible()
  await branchPage(page, 'dashboard')
  await expect(page).toHaveURL(url => url.pathname === `/staff/b/${branchSlug}/dashboard`)
  await branchPage(page, 'statistics')
  await expect(page.locator('#statistics-sales-detail')).toBeVisible()
})

test('mobile analytics keeps sidebar destinations and in-page report drilldowns', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 390, height: 844 })
  await branchPage(page, 'dashboard')
  await page.locator('#header-sidebar-toggle').click()
  await page.locator('#sidebar-group-analytics-toggle').click()
  await page.locator('#sidebar-section-nav-statistics').click()
  await expect(page.locator('#main-sidebar')).toBeHidden()
  await expect(page.locator('main #branch-select-page')).toBeVisible()
  await selectE2eBranch(page)
  await expect(page).toHaveURL(`${adminUrl}/staff/b/${branchSlug}/statistics`)
  const navigation = page.locator('#staff-section-navigation')
  await expect(navigation).toBeVisible()
  await expect(navigation.locator('a')).toHaveCount(3)
  await expect(navigation.locator('#section-nav-statistics')).toHaveAttribute('href', `/staff/b/${branchSlug}/statistics`)
  await expect(navigation.locator('#section-nav-analytics_acquisition')).toHaveAttribute('href', `/staff/b/${branchSlug}/analytics/sources`)
  await expect(navigation.locator('#section-nav-analytics_customers')).toHaveAttribute('href', `/staff/b/${branchSlug}/analytics/customers`)
  await expect(page.locator('#statistics-sales-detail')).toBeVisible()
  await page.locator(`#statistics-sales-detail nav a[href^='/staff/b/${branchSlug}/analytics/channels?']`).click()
  await expect(page.locator('#statistics-report')).toBeVisible()
  await expect(page.locator('#analytics-placeholder')).toHaveCount(0)
  await expect(navigation.locator('a')).toHaveCount(3)
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1)
  await page.screenshot({ path: test.info().outputPath('analytics-mobile.png'), animations: 'disabled' })
})
