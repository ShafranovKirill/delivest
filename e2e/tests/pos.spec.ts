import { expect, test } from '../support/test'
import { adminUrl } from '../support/env'
import { branchPage, expectStatus, orderCard, tagged } from '../support/staff'

test('the cashier can use the POS in a fixed workspace and toggle fullscreen', async ({ staff }) => {
  const cashier = await staff('e2e_cashier')
  const pos = cashier.locator('#pos')

  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 650 }, { width: 320, height: 568 }]) {
    await cashier.setViewportSize(viewport)
    await branchPage(cashier, 'pos')

    await expect.poll(() => pos.evaluate((element) => {
      const { top, bottom } = element.getBoundingClientRect()
      return top >= 0 && bottom <= window.innerHeight + 1 &&
        getComputedStyle(document.documentElement).overflowY === 'hidden'
    })).toBe(true)

    await cashier.locator('[id^="pos-product-"]', { hasText: 'Маргарита' }).click()
    await expect(cashier.locator('#pos-check-total')).toContainText('590')
    await cashier.locator('#pos-pay').click()
    await expect(pos.locator('#pos-payment')).toBeVisible()
    await expect.poll(() => cashier.evaluate(() => window.scrollY)).toBe(0)
    await cashier.locator('#pos-tab-sale').click()
    await cashier.locator('#pos-check [phx-click="less"]').click()
    await expect(cashier.locator('#pos-check-total')).toHaveText('0 ₽')
  }

  const fullscreen = cashier.locator('#pos-fullscreen')
  await fullscreen.click()
  await expect(cashier.locator('#pos:fullscreen')).toBeVisible()
  await cashier.locator('#pos-tab-handout').click()
  await expect(pos.locator('#pos-handout')).toBeVisible()
  await expect(fullscreen).toHaveAttribute('aria-pressed', 'true')
  await fullscreen.click()
  await expect(cashier.locator('#pos:fullscreen')).toHaveCount(0)
  await expect(pos.locator('#pos-handout')).toBeVisible()
})

test('the cashier sells for cash, the kitchen cooks and the cashier hands the order out with a receipt', async ({
  page,
  staff,
}) => {
  test.setTimeout(180_000)
  const cashier = await staff('e2e_cashier')
  await branchPage(cashier, 'pos')

  await cashier.locator('[id^="pos-product-"]', { hasText: 'Маргарита' }).click()
  await cashier.locator('#pos-type-pickup').click()
  await expect(cashier.locator('#pos-check-total')).toContainText('590')

  await cashier.locator('#pos-pay').click()
  await cashier.locator('#pos-cash input').fill('1000')
  await expect(cashier.locator('#pos-change')).toContainText('410')
  await cashier.locator('#pos-confirm').click()

  const done = cashier.locator('#pos-done')
  await expect(done).toContainText('410')
  const number = (await done.locator('.font-mono.text-6xl').innerText()).trim()

  const board = await page.context().newPage()
  await board.goto(`${adminUrl}/board/e2e-board`)
  // The kitchen job moves an accepted order to preparing asynchronously.
  await expect(board.locator('#board-preparing').getByText(number, { exact: true })).toBeVisible({ timeout: 30_000 })

  const kitchen = await staff('e2e_kitchen')
  await branchPage(kitchen, 'kitchen')
  await kitchen.locator('[id^="ticket-"]', { hasText: tagged(number) }).locator('[id^="ready-"]').click()
  await expect(board.locator('#board-ready').getByText(number, { exact: true })).toBeVisible()

  await cashier.locator('#pos-tab-handout').click()
  await cashier.locator('[id^="pos-ready-"]', { hasText: number }).click()
  await expect(cashier.locator('[id^="pos-ready-"]', { hasText: number })).toBeHidden()

  const operator = await staff('e2e_operator')
  await branchPage(operator, 'orders?status=completed')
  const card = orderCard(operator, number)
  await expectStatus(card, 'Выполнен')
  // Fiscal completion is delivered asynchronously after the order is completed.
  await expect(async () => {
    await operator.reload()
    if (!await operator.locator('#shown-order').isVisible()) {
      await card.locator('[id^="order-view-"]').click()
    }
    await expect(operator.locator('#shown-order [id^="receipt-"]').first()).toContainText('Пробит', {
      timeout: 2_000,
    })
  }).toPass({ timeout: 120_000 })
})
