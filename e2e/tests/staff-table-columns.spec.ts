import { expect } from '@playwright/test'
import { branchPage } from '../support/staff'
import { test } from '../support/test'
import { adminUrl } from '../support/env'

test('ordinary staff lists keep independent column choices', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${adminUrl}/staff/clients`)
  await page.locator('[data-phx-main].phx-connected').waitFor()

  const menu = page.locator('#clients-toolbar details[data-toolbar-dropdown]')
  const chooser = menu.locator('details.staff-columns-disclosure')
  const phone = chooser.locator('input.staff-checkbox[data-column="phone"]')
  const phoneHeader = page.locator('#clients-table th[data-column="phone"]')
  await expect(phoneHeader).toBeVisible()
  await menu.locator(':scope > summary').click()
  await chooser.locator(':scope > summary').click()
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
  const stopMenu = page.locator('#stop-list-toolbar details[data-toolbar-dropdown]')
  const stopChooser = stopMenu.locator('details.staff-columns-disclosure')
  await stopMenu.locator(':scope > summary').click()
  await stopChooser.locator(':scope > summary').click()
  await expect(stopChooser.locator('input.staff-checkbox:checked')).toHaveCount(2)
  await expect(page.locator('#stop-list-table th[data-column="column-0"]')).toBeVisible()

  await page.goto(`${adminUrl}/staff/clients`)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await expect(page.locator('#clients-table th[data-column="phone"]')).toBeHidden()
  await menu.locator(':scope > summary').click()
  await chooser.locator(':scope > summary').click()
  await expect(phone).not.toBeChecked()

  await chooser.locator('input[data-column="name"]').uncheck()
  await expect(chooser.locator('input.staff-checkbox:checked')).toHaveCount(1)
  await expect(chooser.locator('input[data-column="status"]')).toBeDisabled()
  await expect(page.locator('#clients-table th[data-column="status"]')).toBeVisible()
})

test('category columns and ordering controls work from the category list', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 1440, height: 900 })
  await branchPage(page, 'categories')

  const table = page.locator('#categories-list-table')
  const chooser = page.locator('#categories-toolbar-more-actions details').filter({ has: page.locator('#categories-list-columns') })
  const status = chooser.locator('input.staff-checkbox[data-column="status"]')
  const nameHeader = table.locator('th[data-column="name"]')
  const statusHeader = table.locator('th[data-column="status"]')

  await expect(nameHeader).toBeVisible()
  await expect(statusHeader).toBeVisible()
  await page.locator('#categories-toolbar-more-actions > summary').click()
  await chooser.locator('summary').click()
  await expect(status).toBeChecked()
  await status.uncheck()
  await expect(statusHeader).toBeHidden()
  await expect(nameHeader).toBeVisible()

  await page.reload()
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await expect(table.locator('th[data-column="status"]')).toBeHidden()
  await expect(table.locator('th[data-column="name"]')).toBeVisible()

  const rows = page.locator('#categories-list tr[id^="category-row-"]')
  const categoryCount = await rows.count()
  expect(categoryCount).toBeGreaterThan(0)
  if (categoryCount > 1) {
    await expect(page.locator('#categories-list .drag-handle[data-move-event="move_category"]')).toHaveCount(categoryCount)
  }

  const firstRow = rows.first()
  const trigger = firstRow.locator('[popovertarget]')
  const menuId = await trigger.getAttribute('popovertarget')
  await trigger.click()
  const productsLink = page.locator(`#${menuId}-popup [role="menuitem"][data-action-id^="category-products-link-"]`)
  await expect(productsLink).toBeVisible()
  await productsLink.click()
  const productsTable = page.locator('table[id^="category-products-"]')
  await expect(productsTable).toBeVisible()
  const productCount = await productsTable.locator('tr[id^="ordered-product-"]').count()
  if (productCount > 1) {
    await expect(productsTable.locator('.drag-handle[data-move-event="move_product"]')).toHaveCount(productCount)
  }
})
