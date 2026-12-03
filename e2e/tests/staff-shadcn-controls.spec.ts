import { test, expect } from '../support/test'
import { adminUrl, branchSlug } from '../support/env'
import { branchPage } from '../support/staff'

test('staff calendar applies both order dates through a single filter change', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 390, height: 844 })
  await branchPage(page, 'orders?period=custom&date_from=2026-12-01&date_to=2026-12-03')

  await page.locator('#orders-custom-period summary').click()
  const trigger = page.locator('#orders-range-calendar [data-calendar-trigger]')
  const popup = page.locator('#orders-range-calendar-popup')
  const calendarChunk = /\/assets\/js\/chunks\/staff_calendar-[^/]+\.js$/
  let releaseCalendar!: () => void
  const pausedCalendar = new Promise<void>(resolve => { releaseCalendar = resolve })
  await page.route(calendarChunk, async route => {
    await pausedCalendar
    await route.continue()
  })

  const calendarRequest = page.waitForRequest(calendarChunk)
  await trigger.click()
  await calendarRequest
  await page.keyboard.press('Escape')
  await expect(popup).toBeHidden()
  await expect(trigger).toBeFocused()
  await trigger.click()
  releaseCalendar()
  await expect(popup.locator('[data-slot=calendar]')).toHaveCount(1)
  await expect(popup.locator('[data-slot=calendar]')).toBeVisible()

  await popup.locator('button[data-day="05.12.2026"]').click()
  await popup.locator('button[data-day="08.12.2026"]').click()
  await expect(page.locator('#orders-date-from')).toHaveValue('2026-12-01')
  await popup.getByRole('button', { name: 'Применить' }).click()

  await expect(popup).toBeHidden()
  await expect(page.locator('#orders-date-from')).toHaveValue('2026-12-05')
  await expect(page.locator('#orders-date-to')).toHaveValue('2026-12-08')
  await expect(page).toHaveURL(/[?&]date_to=2026-12-08/)
})

test('staff flash appears in the toast viewport and dismisses', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.goto(`${adminUrl}/staff/b/${branchSlug}-unavailable/orders`)
  await expect(page).toHaveURL(/\/staff\/branches\/select/)
  const toast = page.locator('[data-slot=toast-viewport] [data-slot=toast][data-type=error]')
  await expect(toast).toBeVisible()
  await toast.locator('[data-slot=toast-close]').click()
  await expect(toast).toBeHidden()
  await expect(page.locator('#flash-error')).toHaveCount(0)
})

test('keyboard navigation reaches product column settings inside the action menu', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await branchPage(page, 'products')
  const trigger = page.locator('#product-more-actions > summary')
  const columns = page.locator('#product-more-actions-content details')
  const disclosure = columns.locator('summary')

  await trigger.focus()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('End')
  await expect(disclosure).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(columns).toHaveAttribute('open', '')
  await page.keyboard.press('Tab')
  await expect(columns.locator('input[type=checkbox]:enabled').first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(disclosure).toBeFocused()
  await expect(columns).not.toHaveAttribute('open', '')
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
})

test('order selects preserve the empty filter, keyboard focus and the server-backed URL', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await branchPage(page, 'orders?period=all&receiving=pickup')
  await page.locator('#orders-extra-filters > summary').click()
  const trigger = page.locator('#orders-receiving-trigger')
  await trigger.click()
  await page.getByRole('option', { name: 'Доставка', exact: true }).click()
  await expect(page).toHaveURL(/[?&]receiving=delivery/)
  await expect(trigger).toBeFocused()
  await trigger.press('Enter')
  await page.keyboard.press('Home')
  await page.keyboard.press('Enter')
  await expect(page.locator('#orders-receiving')).toHaveValue('')
  await expect(page).not.toHaveURL(/[?&]receiving=/)
})

test('order filters keep working when the Select module is unavailable', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.route('**/assets/js/staff_select.js*', route => route.abort())
  await branchPage(page, 'orders?period=all')
  await page.locator('#orders-extra-filters > summary').click()
  const receiving = page.locator('#orders-receiving')
  await expect(receiving).toBeVisible()
  await receiving.selectOption('pickup')
  await expect(page).toHaveURL(/[?&]receiving=pickup/)
  await expect(page.locator('#orders-receiving-trigger')).toHaveCount(0)
})

test('focus follows the order period when Select finishes loading', async ({ staff }) => {
  const page = await staff('e2e_admin')
  let release!: () => void
  const loaded = new Promise<void>(resolve => { release = resolve })
  await page.route('**/assets/js/staff_select.js*', async route => {
    await loaded
    await route.continue()
  })
  try {
    await branchPage(page, 'orders')
    const period = page.locator('#orders-period')
    await period.focus()
    await expect(period).toBeFocused()
    release()
    await expect(page.locator('#orders-period-trigger')).toBeFocused()
  } finally {
    release()
  }
})
