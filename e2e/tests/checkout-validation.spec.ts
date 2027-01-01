import { openCheckout } from '../support/customer'
import { expect, test } from '../support/test'

test('checkout associates server validation with editable fields', async ({ page }) => {
  const phone = page.locator('#checkout-phone')
  const submit = page.getByRole('button', { name: 'Оформить заказ' })
  let attempts = 0

  await page.route('**/client/orders', async (route) => {
    if (route.request().method() !== 'POST') return route.continue()

    attempts++
    if (attempts > 2) return route.continue()

    await route.fulfill({
      status: 422,
      json: {
        error: 'validation_failed',
        message: 'Validation failed',
        details:
          attempts === 1
            ? { customer_phone: ['must be in E.164 format'] }
            : { comment: ['should be at most 500 character(s)'] },
      },
    })
  })

  await openCheckout(page, 'pickup')
  await phone.fill('+79990001122')
  await submit.click()

  await expect(phone).toBeFocused()
  await expect(phone).toHaveAttribute('aria-invalid', 'true')
  await expect(phone).toHaveAttribute('aria-describedby', 'checkout-phone-error')
  await expect(page.locator('#checkout-phone-error')).toHaveText(
    'Проверьте номер телефона. Формат: +7 и 10 цифр',
  )
  await phone.fill('+79990001123')
  await expect(phone).not.toHaveAttribute('aria-describedby', 'checkout-phone-error')
  await expect(page.locator('#checkout-phone-error')).toHaveCount(0)

  await page.getByRole('button', { name: /Добавить комментарий/ }).click()
  const comment = page.getByRole('textbox', { name: 'Комментарий к заказу' })
  await comment.fill('я'.repeat(501))
  await submit.click()

  await expect(comment).toBeFocused()
  await expect(comment).toHaveAttribute('aria-invalid', 'true')
  await expect(comment).toHaveAttribute('aria-describedby', 'checkout-comment-error')
  await expect(page.locator('#checkout-comment-error')).toHaveText(
    'Проверьте комментарий. Допустимо до 500 символов',
  )
  await comment.fill('Без лука')
  await expect(page.locator('#checkout-comment-error')).toHaveCount(0)

  await submit.click()
  await expect(page).toHaveURL(/\/checkout\/order\/[^/]+$/)
  expect(attempts).toBe(3)
})

test('checkout blocks on a failed preview and confirms the amount after retry', async ({ page }) => {
  let offline = true
  let quoted: { total: number; cart_revision: string } | undefined
  await page.route('**/client/cart/*/preview', async (route) => {
    if (offline) return route.abort('failed')
    const response = await route.fetch()
    quoted = (await response.json()).data
    await route.fulfill({ response })
  })
  await openCheckout(page, 'pickup')
  const submit = page.getByRole('button', { name: 'Оформить заказ' })
  const retry = page.getByRole('alert').getByRole('button', { name: 'Попробовать снова' })
  await expect(retry).toBeVisible()
  await expect(submit).toBeDisabled()
  offline = false
  await retry.click()
  await expect(submit).toBeEnabled()
  await page.locator('#checkout-phone').fill('+79990001122')
  const request = page.waitForRequest((req) =>
    req.method() === 'POST' && new URL(req.url()).pathname.endsWith('/client/orders'),
  )
  await submit.click()
  const payload = (await request).postDataJSON()
  expect(quoted?.total).toBe(59000)
  expect(payload.confirmed_payment_total).toBe(quoted?.total)
  expect(payload.cart_revision).toBe(quoted?.cart_revision)
  await expect(page).toHaveURL(/\/checkout\/order\/[^/]+$/)
})
