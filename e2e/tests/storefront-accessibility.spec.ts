import { expect, test, type Page } from '@playwright/test'

let authSession = 0

async function signIn(page: Page, phone: string) {
  const ip = `198.19.90.${++authSession}`
  // Keep the real login flow while separating its IP quota from other browser tests.
  await page.route('**/client/auth/**', (route) =>
    route.continue({ headers: { ...route.request().headers(), 'x-forwarded-for': ip } }),
  )
  await page.goto('/e2e')
  await page.locator('header').getByRole('button', { name: 'Войти' }).click()
  await page.getByRole('dialog').locator('input[name="phone"]').fill(phone)
  await page.getByRole('button', { name: 'Продолжить' }).click()
  await expect(page.locator('header').getByRole('button', { name: 'Профиль' })).toBeVisible()
}

test('address list distinguishes a failed request, a recovered list and an empty list', async ({
  page,
}) => {
  await signIn(page, '+79985550128')
  const address = {
    id: '51dfa480-2b40-4b57-9af6-fb17cd19c12b',
    label: 'Контрольный адрес',
    city: 'Москва',
    street: 'Тверская',
    house: '7',
  }
  let response: 'failed' | 'populated' | 'empty' = 'failed'
  await page.route('**/client/addresses', (route) => {
    if (response === 'failed') {
      return route.fulfill({ status: 503, json: { error: { code: 'server_error' } } })
    }
    return route.fulfill({ json: { data: response === 'populated' ? [address] : [] } })
  })

  await page.goto('/e2e/addresses')
  const error = page.getByRole('alert').filter({ hasText: 'Не удалось загрузить адреса' })
  const retry = page.getByRole('button', { name: 'Попробовать снова' })
  const empty = page.getByText('Адресов пока нет', { exact: true })
  await expect(error).toBeVisible()
  await expect(retry).toBeEnabled()
  await expect(empty).toBeHidden()

  response = 'populated'
  await retry.click()
  await expect(page.getByRole('button', { name: /Контрольный адрес/ })).toBeVisible()
  await expect(error).toBeHidden()

  response = 'empty'
  await page.reload()
  await expect(empty).toBeVisible()
  await expect(
    page.getByText('Адрес сохранится автоматически после заказа с доставкой'),
  ).toBeVisible()
  await expect(error).toBeHidden()
  await expect(retry).toBeHidden()
})

for (const width of [390, 1280]) {
  test(`product dialog captures, traps and returns focus at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    let releaseChunk!: () => void
    const chunkGate = new Promise<void>((resolve) => {
      releaseChunk = resolve
    })
    await page.route(/\/assets\/ProductModal-[^/]+\.js(?:\?|$)/, async (route) => {
      await chunkGate
      await route.continue()
    })

    try {
      await page.goto('/e2e')
      const card = page.getByRole('button', { name: 'Маргарита', exact: true }).first()
      await card.focus()
      await page.keyboard.press('Enter')

      const pending = page.getByRole('dialog', { name: 'Загружаем товар' })
      const returnButton = pending.getByRole('button', { name: 'Вернуться в меню' })
      await expect(returnButton).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(returnButton).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await expect(returnButton).toBeFocused()

      releaseChunk()
      const dialog = page.getByRole('dialog', { name: 'Маргарита' })
      const close = dialog.getByRole('button', { name: 'Закрыть' })
      const add = dialog.getByRole('button', { name: /В корзину за 590/ })
      await expect(dialog.getByRole('heading', { name: 'Маргарита' })).toBeVisible()
      await expect(close).toBeFocused()
      await page.keyboard.press('Shift+Tab')
      await expect(add).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(close).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(add).toBeFocused()

      await page.setViewportSize({ width: width === 390 ? 1280 : 390, height: 844 })
      await expect(close).toBeFocused()

      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
      await expect(card).toBeFocused()
      await expect(page).toHaveURL(/\/e2e\/?$/)
    } finally {
      releaseChunk()
    }
  })
}

test('a direct product link gets dialog focus and Escape returns to the menu URL', async ({
  page,
}) => {
  await page.goto('/e2e/product/e2e-1')
  const dialog = page.getByRole('dialog', { name: 'Маргарита' })
  await expect(dialog.getByRole('button', { name: 'Закрыть' })).toBeFocused()
  await expect(page).toHaveURL(/\/e2e\/product\/e2e-1$/)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(page).toHaveURL(/\/e2e\/?$/)
})

test('loyalty page exposes a single main with the balance and rewards', async ({ page }) => {
  await page.route('**/client/storefront/v1/bootstrap?*', async (route) => {
    const response = await route.fetch()
    const body = (await response.json()) as {
      selected_branch: { slug: string; branch_info: { loyalty?: { enabled: boolean } } } | null
      branches: Array<{ slug: string; branch_info: { loyalty?: { enabled: boolean } } }>
    }
    for (const branch of [...body.branches, body.selected_branch]) {
      if (branch?.slug === 'e2e') {
        branch.branch_info.loyalty = { ...branch.branch_info.loyalty, enabled: true }
      }
    }
    await route.fulfill({ response, json: body })
  })
  await page.route('**/client/loyalty?*', (route) =>
    route.fulfill({
      json: {
        data: {
          enabled: true,
          balance: 120,
          history: [],
          products: [
            {
              id: 'c59524d8-641e-434e-8454-2150277f90a8',
              name: 'Контрольная награда',
              stars_price: 90,
            },
          ],
        },
      },
    }),
  )
  await signIn(page, '+79985550129')
  await page.goto('/e2e/stars')
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { name: 'Товары за звёзды' })).toBeVisible()
  await expect(main.getByText(/^120\s*★$/)).toBeVisible()
  await expect(main.getByRole('heading', { name: 'Контрольная награда' })).toBeVisible()
  await expect(main).toHaveCount(1)
  await expect(page.locator('main')).toHaveCount(1)
})
