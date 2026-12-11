import { expect, test } from '../support/test'
import { branchPage } from '../support/staff'

test('on mobile a new order scrolls inside the catalog and the checkout form', async ({ staff }) => {
  const operator = await staff('e2e_operator')
  await operator.setViewportSize({ width: 390, height: 480 })
  await branchPage(operator, 'orders/new')

  const workspace = operator.locator('#order-workspace')
  const catalog = workspace.locator('#catalog-products')
  const search = workspace.locator('#catalog-search')
  const [checkoutTab, checkoutButton] = await workspace.locator('button[phx-value-tab="details"]').all()
  const initialSearchTop = (await search.boundingBox())!.y
  const catalogBox = (await catalog.boundingBox())!
  await operator.mouse.move(catalogBox.x + catalogBox.width / 2, catalogBox.y + catalogBox.height / 2)
  await operator.mouse.wheel(0, 600)
  await expect.poll(() => catalog.evaluate(list => list.scrollTop)).toBeGreaterThan(0)
  expect((await search.boundingBox())!.y).toBe(initialSearchTop)
  expect(await operator.evaluate(() => window.scrollY)).toBe(0)

  const cartToggle = workspace.locator('[phx-click="toggle_mobile_cart"]')
  const catalogOffset = await catalog.evaluate(list => list.scrollTop)
  await cartToggle.click()
  await expect(checkoutButton).toBeInViewport({ ratio: 1 })
  await cartToggle.click()
  await expect(catalog).toBeVisible()
  await expect.poll(() => catalog.evaluate(list => list.scrollTop)).toBe(catalogOffset)
  await checkoutTab.click()
  const form = workspace.locator('#order-checkout-scroll')
  await expect(form).toBeVisible()
  const fulfillment = form.locator('#order-fulfillment')
  const delivery = fulfillment.locator('input[value="delivery"]')
  const pickup = fulfillment.locator('input[value="pickup"]')
  const street = form.locator('[name="order[address][street]"]')

  await fulfillment.scrollIntoViewIfNeeded()
  const position = async () => Math.round((await fulfillment.boundingBox())!.y)
  const originalPosition = await position()
  await delivery.check()
  await expect(street).toBeVisible()
  expect(await position()).toBe(originalPosition)
  await pickup.check()
  await expect(street).toHaveCount(0)
  expect(await position()).toBe(originalPosition)

  const formBox = (await form.boundingBox())!
  await operator.mouse.move(formBox.x + formBox.width / 2, formBox.y + formBox.height / 2)
  await operator.mouse.wheel(0, 600)
  await expect.poll(() => form.evaluate(panel => panel.scrollTop)).toBeGreaterThan(0)
  expect(await operator.evaluate(() => window.scrollY)).toBe(0)
  await expect(workspace.locator('button[type="submit"][form="order-details-form"]')).toBeInViewport()
})

test('an order created by an operator reaches the kitchen without manual confirmation', async ({ staff }) => {
  const operator = await staff('e2e_operator')
  await operator.setViewportSize({ width: 1440, height: 1000 })
  await branchPage(operator, 'orders/new')
  await operator.locator('[id^="catalog-product-"]', { hasText: 'Маргарита' }).click()
  const marker = `Автопринятие ${Date.now()}`
  await operator.locator('#order_customer_phone').fill('+79995551234')
  await operator.locator('#order_customer_name').fill(marker)
  await operator.locator('#order_comment').fill(marker)
  await operator.locator('button[type="submit"][form="order-details-form"]').click()
  await expect(operator).toHaveURL(/\/orders$/)

  const card = operator.locator('#orders article').filter({ hasText: marker })
  await expect(card.locator('[id^="order-next-"]')).not.toContainText('Подтвердить')
  const orderId = (await card.locator('[id^="order-status-"]').getAttribute('id'))!.replace('order-status-', '')

  const composition = card.locator('.orders-card-products')
  for (const width of [1440, 390, 320]) {
    await operator.setViewportSize({ width, height: 844 })
    await composition.locator('summary').click()
    await expect(composition.locator('li').filter({ hasText: 'Маргарита' })).toBeVisible()
    await expect(operator.locator('#shown-order')).toHaveCount(0)
    await expect.poll(() => operator.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )).toBeLessThanOrEqual(1)
    await composition.locator('summary').click()
    await expect(composition.locator('ul')).toBeHidden()
  }
  await operator.setViewportSize({ width: 390, height: 844 })
  const customer = card.locator(`#order-customer-${orderId}`)
  const dialog = operator.getByRole('dialog', { name: marker })
  await expect(customer).toContainText('+7 (999) 555-12-34')
  await customer.click()
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('#order-customer-close')).toBeFocused()
  await expect(dialog.locator(`#customer-history-order-${orderId}`)).toBeVisible()
  await operator.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(customer).toBeFocused()

  await card.locator(`#order-view-${orderId}`).click()
  const detailCustomer = operator.locator(`#shown-order #order-customer-${orderId}`)
  await detailCustomer.click()
  await expect(dialog).toBeVisible()
  await dialog.locator('#order-customer-close').click()
  await expect(operator.locator('#shown-order')).toBeVisible()
  await expect(detailCustomer).toBeFocused()

  await operator.locator('#order-slideover-sheet [data-sheet-close]').click()
  await expect(operator.locator('#order-slideover-sheet')).not.toHaveAttribute('data-open', 'true')
  await expect(card.locator(`#order-status-${orderId}`)).toHaveText('Готовится')

  const kitchen = await staff('e2e_kitchen')
  await branchPage(kitchen, 'kitchen')
  await expect(kitchen.locator(`#ticket-${orderId}`)).toBeVisible()
  await expect(kitchen.locator('#sidebar-group-orders')).toHaveAttribute('open', '')
  await expect(kitchen.locator('#sidebar-section-nav-kitchen')).toHaveAttribute('aria-current', 'page')

  for (const width of [1440, 390]) {
    await kitchen.setViewportSize({ width, height: 1000 })
    const padding = await kitchen.locator('main').evaluate((main) => {
      const style = getComputedStyle(main)
      return [style.paddingTop, style.paddingRight, style.paddingLeft].map(parseFloat)
    })
    for (const value of padding) expect(value).toBeGreaterThanOrEqual(8)
    await expect(kitchen.locator('#staff-page-header')).toBeVisible()
    if (width === 390) {
      await expect(kitchen.locator('#staff-context-navigation #section-nav-kitchen')).toBeVisible()
    }
    await kitchen.screenshot({ path: test.info().outputPath(`kitchen-${width}.png`), animations: 'disabled' })
  }

  await kitchen.setViewportSize({ width: 1440, height: 1000 })
  await kitchen.locator('#kitchen-start').click()
  await expect(kitchen.locator('#kitchen-fullscreen-toolbar')).toBeVisible()
  await expect(kitchen.locator('#kitchen-screen')).toHaveJSProperty('clientWidth', 1440)
  await kitchen.screenshot({ path: test.info().outputPath('kitchen-fullscreen.png'), animations: 'disabled' })
  await kitchen.locator('#kitchen-stop').click()
  await expect(kitchen.locator('#kitchen-fullscreen-toolbar')).toBeHidden()

  await kitchen.setViewportSize({ width: 320, height: 568 })
  const ready = kitchen.locator(`#ready-${orderId}`)
  const undo = kitchen.locator(`#undo-${orderId}`)
  await ready.click()
  await expect(undo).toBeInViewport()
  await undo.click()
  await expect(ready).toBeVisible()
  await expect(card.locator(`#order-status-${orderId}`)).toHaveText('Готовится')
  await ready.click()
  await expect(undo).toBeVisible()
  await expect(card.locator(`#order-status-${orderId}`)).toHaveText('Готов', { timeout: 35_000 })
  await expect(kitchen.locator(`#ticket-${orderId}`)).toHaveCount(0)
})
