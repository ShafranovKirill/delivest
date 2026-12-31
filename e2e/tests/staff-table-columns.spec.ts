import { expect } from '@playwright/test'
import { branchPage } from '../support/staff'
import { test } from '../support/test'
import { adminUrl } from '../support/env'

test('ordinary staff lists keep independent column choices', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${adminUrl}/staff/clients`)
  await page.locator('[data-phx-main].phx-connected').waitFor()

  const chooser = page.locator('details.staff-column-chooser').filter({ has: page.locator('#clients-columns') })
  const phone = chooser.locator('input.staff-checkbox[data-column="phone"]')
  const phoneHeader = page.locator('#clients-table th[data-column="phone"]')
  await expect(phoneHeader).toBeVisible()
  await chooser.locator('summary').click()
  await expect(phone).toBeChecked()

  await phone.focus()
  await page.keyboard.press('Space')
  await expect(phone).not.toBeChecked()
  await expect(phoneHeader).toBeHidden()
  await page.keyboard.press('Space')
  await expect(phone).toBeChecked()
  await expect(phoneHeader).toBeVisible()
  await phone.uncheck()
  await expect(phoneHeader).toBeHidden()

  await branchPage(page, 'products/stops')
  const stopChooser = page.locator('details.staff-column-chooser').filter({ has: page.locator('#stop-list-columns') })
  await stopChooser.locator('summary').click()
  await expect(stopChooser.locator('input.staff-checkbox:checked')).toHaveCount(2)
  await expect(page.locator('#stop-list-table th[data-column="column-0"]')).toBeVisible()

  await page.goto(`${adminUrl}/staff/clients`)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await expect(page.locator('#clients-table th[data-column="phone"]')).toBeHidden()
  await chooser.locator('summary').click()
  await expect(phone).not.toBeChecked()

  await chooser.locator('input[data-column="name"]').uncheck()
  await expect(chooser.locator('input.staff-checkbox:checked')).toHaveCount(1)
  await expect(chooser.locator('input[data-column="status"]')).toBeDisabled()
  await expect(page.locator('#clients-table th[data-column="status"]')).toBeVisible()
})
