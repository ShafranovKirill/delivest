import { expect, type Browser, type Locator, type Page } from '@playwright/test'
import { adminUrl, branchSlug, staffPassword } from './env'

let staffSessionCounter = 0

export const signIn = async (browser: Browser, login: string) => {
  const session = ++staffSessionCounter
  // Independent staff sessions need separate IPs so they do not share a login quota.
  const context = await browser.newContext({
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
  })
  // Third-party map tiles must not receive the synthetic staff login header.
  await context.route(`${adminUrl}/staff/auth/**`, route => route.continue({
    headers: { ...route.request().headers(), 'x-forwarded-for': `198.18.${session >> 8}.${session & 255}` },
  }))
  const page = await context.newPage()
  await page.goto(`${adminUrl}/staff/auth/login`)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await page.locator('#user_login').fill(login)
  await page.locator('#user_password').fill(staffPassword)
  await page.locator('#user_password').press('Enter')
  await expect(page).toHaveURL((url) => !url.pathname.startsWith('/staff/auth'))
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await page.waitForLoadState('networkidle')
  return page
}

export const branchPage = async (page: Page, path: string) => {
  const response = await page.goto(`${adminUrl}/staff/b/${branchSlug}/${path}`)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  return response
}

export const tagged = (number: string) => new RegExp(`#${number}(?!\\d)`)

export const orderCard = (page: Page, number: string) =>
  page.locator('#orders article', { hasText: tagged(number) })

export const expectStatus = (card: Locator, status: string, timeout = 15_000) =>
  expect(card.locator('[id^="order-status-"]')).toHaveText(status, { timeout })

export const advance = async (card: Locator, label: string) => {
  const next = card.locator('[id^="order-next-"]')
  await expect(next).toContainText(label)
  await next.click()
}
