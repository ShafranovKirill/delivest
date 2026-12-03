import { expect, test } from '../support/test'
import { placeOrder } from '../support/customer'
import { advance, branchPage, expectStatus, orderCard, tagged } from '../support/staff'

test('a delivery order goes from the customer through the kitchen to the courier', async ({
  page,
  staff,
}) => {
  // Hold the revised cart until the checkout form is visible.
  let releaseContext!: () => void
  const contextGate = new Promise<void>(resolve => { releaseContext = resolve })
  let attempts = 0
  await page.route('**/client/cart/*/context', async route => {
    if (++attempts === 1) {
      await route.fulfill({ status: 503, json: { error: 'unavailable' } })
      return
    }
    const response = await route.fetch()
    await contextGate
    await route.fulfill({ response })
  })
  const placed = placeOrder(page, 'delivery')
  const submit = page.getByRole('button', { name: 'Оформить заказ' })
  try {
    const error = page.getByRole('alert').filter({ hasText: 'Не удалось обновить корзину' })
    await Promise.race([expect(error).toBeVisible(), placed])
    await expect(submit).toBeDisabled()
    await error.getByRole('button', { name: 'Попробовать снова' }).click()
    await expect.poll(() => attempts).toBe(2)
    await expect(submit).toBeDisabled()
  } finally {
    releaseContext()
  }
  const number = await placed

  const operator = await staff('e2e_operator')
  await branchPage(operator, 'orders')
  const card = orderCard(operator, number)
  await expectStatus(card, 'Новый')
  await advance(card, 'Подтвердить')
  const status = card.locator('[id^="order-status-"]')
  await expect.poll(() => status.innerText().then(text => text.trim())).toMatch(/^(Подтверждён|Готовится)$/)
  if ((await status.innerText()).trim() === 'Подтверждён') {
    await advance(card, 'Передать на кухню')
  }
  await expectStatus(card, 'Готовится')

  const kitchen = await staff('e2e_kitchen')
  await branchPage(kitchen, 'kitchen')
  const ticket = kitchen.locator('[id^="ticket-"]', { hasText: tagged(number) })
  await ticket.locator('[id^="ready-"]').click()
  // The kitchen allows 10 seconds to undo, then Oban processes the scheduled job.
  await expectStatus(card, 'Готов', 30_000)

  const courier = await staff('e2e_courier')
  await branchPage(courier, 'deliveries')
  const delivery = courier.locator('[id^="delivery-"]', { hasText: tagged(number) }).first()
  await delivery.locator('[id^="take-"]').click()
  await delivery.locator('[id^="pick-up-"]').click()
  await expectStatus(card, 'Доставляется')
  const handOver = delivery.locator('[id^="hand-over-"]')
  const requiresConfirmation = await handOver.getAttribute('data-confirm')
  await handOver.click()
  if (requiresConfirmation) {
    const prompt = courier.locator('#staff-action-confirmation')
    await prompt.getByRole('button', { name: 'Отмена', exact: true }).click()
    await expectStatus(card, 'Доставляется')
    await handOver.click()
    await prompt.getByRole('button', { name: 'Подтвердить', exact: true }).click()
  }
  await expectStatus(card, 'Выполнен')
  await expect(courier.locator('#courier-mine', { hasText: tagged(number) })).toBeHidden()
})
