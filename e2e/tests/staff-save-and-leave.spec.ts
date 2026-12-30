import { expect } from '@playwright/test'
import { test } from '../support/test'
import { adminUrl } from '../support/env'

test('save and leave waits for a valid network settings save before returning', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.goto(`${adminUrl}/staff/franchise/seller`)
  const inn = page.locator('#franchise-settings-form input[name="settings[inn]"]')
  const save = page.locator('#franchise-settings-form button[type="submit"]')
  const networkSettings = page.locator('#sidebar-settings-navigation #sidebar-settings-nav-franchise')
  const saveAndLeave = page.locator('#staff-unsaved-save')
  const initial = await inn.inputValue()
  const next = initial === '7700000000' ? '7800000000' : '7700000000'
  await expect(networkSettings).toHaveAttribute('href', '/staff/franchise')

  try {
    await inn.fill('123')
    await networkSettings.click()
    await expect(saveAndLeave).toBeVisible()
    await saveAndLeave.click()
    await expect(inn).toHaveClass(/input-error/)
    await expect(page).toHaveURL(/\/staff\/franchise\/seller$/)
    await expect(inn).toHaveValue('123')

    await inn.fill(next)
    await inn.press('Tab')
    await networkSettings.click()
    await saveAndLeave.click()
    await expect(page).toHaveURL(/\/staff\/franchise$/)
    await page.locator('#franchise-section-seller').click()
    await expect(inn).toHaveValue(next)
  } finally {
    await page.goto(`${adminUrl}/staff/franchise/seller`)
    if ((await inn.inputValue()) !== initial) {
      await inn.fill(initial)
      await save.click()
      await expect(save).toBeDisabled()
      await expect(page.locator('#flash-group')).toContainText(/сохран|saved/i)
    }
  }
})
