import { expect } from '@playwright/test'
import { adminUrl } from '../support/env'
import { branchPage } from '../support/staff'
import { test } from '../support/test'

const palette = {
  light: {
    page: '#f7f7f8', surface: '#fff', text: '#232329', help: '#65656e',
    line: '#dedee3', hoverLine: '#eeeef1', action: '#484848', actionText: '#fff',
    actionHover: '#484848', accent: '#eee', focus: '#484848',
    success: ['#205334', '#e6f6ec', '#c2e5cf'],
    warning: ['#694712', '#fcf3dd', '#eedeb5'],
    error: ['#a12c3c', '#fff0f2', '#efcbd3'],
    danger: ['#a12c3c', '#7e1f30', '#fff'],
    pageRgb: 'rgb(247, 247, 248)', surfaceRgb: 'rgb(255, 255, 255)',
    textRgb: 'rgb(35, 35, 41)',
  },
  dark: {
    page: '#18181c', surface: '#232327', text: '#f5f4f4', help: '#b6b4bd',
    line: '#404047', hoverLine: '#343439', action: '#484848', actionText: '#fff',
    actionHover: '#ddd', accent: '#383838', focus: '#bbb',
    success: ['#b4ecc5', '#243c2f', '#395840'],
    warning: ['#f5dc9e', '#3c3425', '#645536'],
    error: ['#ff969d', '#40272c', '#67404b'],
    danger: ['#9a3244', '#ac3e53', '#fff'],
    pageRgb: 'rgb(24, 24, 28)', surfaceRgb: 'rgb(35, 35, 39)',
    textRgb: 'rgb(245, 244, 244)',
  },
} as const

const tokenNames = [
  'page', 'surface', 'text', 'help', 'line', 'line-hover', 'action',
  'action-text', 'action-hover', 'accent-surface', 'focus',
  'success-text', 'success-bg', 'success-line',
  'warning-text', 'warning-bg', 'warning-line',
  'error-text', 'error-bg', 'error-line',
  'danger', 'danger-hover', 'danger-text',
] as const

function expectedTokens(theme: 'light' | 'dark') {
  const p = palette[theme]
  return [
    p.page, p.surface, p.text, p.help, p.line, p.hoverLine, p.action,
    p.actionText, p.actionHover, p.accent, p.focus,
    ...p.success, ...p.warning, ...p.error, ...p.danger,
  ]
}

for (const theme of ['light', 'dark'] as const) {
  test(`${theme} staff palette matches semantic roles and portaled surface`, async ({ staff }) => {
    const page = await staff('e2e_admin')
    await page.addInitScript(selected => localStorage.setItem('phx:theme', selected), theme)
    await branchPage(page, 'dashboard')
    await page.goto(`${adminUrl}/staff/foundation-gallery?view=list`)
    await page.getByRole('combobox', { name: 'Select a fixture product' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-staff-ui', 'true')
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)

    const result = await page.evaluate((names) => {
      const root = getComputedStyle(document.documentElement)
      const portal = document.querySelector<HTMLElement>('[data-slot="combobox-content"]')!
      const computed = {
        tokens: names.map(name => root.getPropertyValue(`--staff-${name}`).trim()),
        page: getComputedStyle(document.body).backgroundColor,
        sidebar: getComputedStyle(document.querySelector('#main-sidebar')!).backgroundColor,
        portal: getComputedStyle(portal).backgroundColor,
        portalText: getComputedStyle(portal).color,
        portalInsideShell: !!portal.closest('.foundation-shell'),
        bodyFontSize: getComputedStyle(document.body).fontSize,
      }
      return computed
    }, tokenNames)

    expect(result.tokens).toEqual(expectedTokens(theme))
    expect(result.page).toBe(palette[theme].pageRgb)
    expect(result.sidebar).toBe(palette[theme].surfaceRgb)
    expect(result.portal).toBe(palette[theme].surfaceRgb)
    expect(result.portalText).toBe(palette[theme].textRgb)
    expect(result.portalInsideShell).toBe(false)
    expect(result.bodyFontSize).toBe('15px')
    await expect.poll(() => page.evaluate(async () => {
      await document.fonts.ready
      return document.fonts.check('15px Inter', 'Товары')
    })).toBe(true)
  })
}

test('public document keeps its original palette and type scale', async ({ page }) => {
  await page.goto(adminUrl)
  await expect(page.locator('html')).not.toHaveAttribute('data-staff-ui', 'true')
  const result = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement)
    return {
      staffPage: root.getPropertyValue('--staff-page').trim(),
      fontSize: getComputedStyle(document.body).fontSize,
      color: getComputedStyle(document.body).color,
    }
  })
  expect(result.staffPage).toBe('')
  expect(result.fontSize).toBe('16px')
  expect(result.color).not.toBe(palette.light.textRgb)
})
