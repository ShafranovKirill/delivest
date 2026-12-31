import { test, expect } from '../support/test'
import { adminUrl } from '../support/env'

const productsUrl = `${adminUrl}/staff/b/e2e-pagination/products`
const pageOneUrl = `${productsUrl}?page=1&page_size=20`
const pageTwoUrl = `${productsUrl}?page=2&page_size=20`

const rows = (page: import('@playwright/test').Page) => page.locator('tbody#products tr[id]')
const names = async (page: import('@playwright/test').Page) =>
  rows(page).locator('td[data-column="name"] a').allTextContents()
const waitForLiveView = (page: import('@playwright/test').Page) =>
  page.locator('[data-phx-main].phx-connected').waitFor()

const expectFirstPage = async (page: import('@playwright/test').Page) => {
  await expect(rows(page)).toHaveCount(20)
  await expect(page).toHaveURL(/(?:\?|&)page=1(?:&|$)/)
}

test('staff product pagination preserves pages, filters, sorting, and browser history', async ({ staff }) => {
  const page = await staff('e2e_pagination')
  await page.goto(pageOneUrl)
  await waitForLiveView(page)
  await expectFirstPage(page)
  const firstPageNames = await names(page)
  expect(firstPageNames).toHaveLength(20)
  expect(firstPageNames).not.toContain('Pagination Hidden')

  await page.locator('[data-slot=pagination] a[rel=next]').click()
  await expect(page).toHaveURL(/(?:\?|&)page=2(?:&|$)/)
  await expect(rows(page)).toHaveCount(1)
  const secondPageNames = await names(page)
  expect(new Set([...firstPageNames, ...secondPageNames]).size).toBe(21)
  expect([...firstPageNames, ...secondPageNames].sort()).toEqual(
    Array.from({ length: 21 }, (_, index) => `Pagination ${String(index + 1).padStart(2, '0')}`),
  )
  expect(secondPageNames).not.toContain('Pagination Hidden')

  const deepLink = page.url()
  await page.reload()
  await waitForLiveView(page)
  await expect(rows(page)).toHaveCount(1)
  await expect(names(page)).resolves.toEqual(secondPageNames)
  await page.goBack()
  await waitForLiveView(page)
  await expectFirstPage(page)
  await expect(names(page)).resolves.toEqual(firstPageNames)

  await page.goto(pageTwoUrl)
  await waitForLiveView(page)
  await page.locator('#products-filter input[name="search"]').fill('Pagination 01')
  await expect(page).toHaveURL(/(?:\?|&)page=1(?:&|$)/)
  await expect(rows(page)).toHaveCount(1)
  await expect(names(page)).resolves.toEqual(['Pagination 01'])

  await page.goto(pageTwoUrl)
  await waitForLiveView(page)
  await page.locator('#products-filter select[name="category_id"]').selectOption({ label: 'E2E Pagination A' })
  await expect(page).toHaveURL(/(?:\?|&)page=1(?:&|$)/)
  await expect(rows(page)).toHaveCount(6)

  await page.goto(pageTwoUrl)
  await waitForLiveView(page)
  await page.locator('#products-filter select[name="is_active"]').selectOption('true')
  await expect(page).toHaveURL(/(?:\?|&)page=1(?:&|$)/)
  await expect(rows(page)).toHaveCount(11)

  await page.goto(pageTwoUrl)
  await waitForLiveView(page)
  const nameSort = page.locator('table thead th[data-column="name"] a')
  await nameSort.click()
  await expectFirstPage(page)
  await expect(page).toHaveURL(/order_directions\[\]=asc/)
  await expect(rows(page).first().locator('td[data-column="name"] a')).toHaveText('Pagination 01')
  await nameSort.click()
  await expectFirstPage(page)
  await expect(page).toHaveURL(/order_directions\[\]=desc/)
  await expect(rows(page).first().locator('td[data-column="name"] a')).toHaveText('Pagination 21')

  await page.goto(deepLink)
  await expect(rows(page)).toHaveCount(1)
  await expect(names(page)).resolves.toEqual(secondPageNames)

  await page.goto(`${adminUrl}/staff/b/e2e-pagination-other/products`)
  await expect(page).toHaveURL(/\/staff\/branches\/select/)
})

test('a branch operator cannot browse a category from another branch', async ({ staff }) => {
  const admin = await staff('e2e_admin')
  await admin.goto(`${adminUrl}/staff/b/e2e/products`)
  await waitForLiveView(admin)
  const foreignCategory = admin.locator('#products-filter select[name="category_id"] option', { hasText: 'Пицца' })
  const foreignCategoryId = await foreignCategory.getAttribute('value')
  expect(foreignCategoryId).toBeTruthy()

  const operator = await staff('e2e_pagination')
  await operator.goto(pageOneUrl)
  await waitForLiveView(operator)
  await expect(operator.locator('#products-filter select[name="category_id"] option', { hasText: 'Пицца' })).toHaveCount(0)
  await expect(rows(operator)).toHaveCount(20)

  const ownCategory = operator.locator('#products-filter select[name="category_id"] option', { hasText: 'E2E Pagination A' })
  const ownCategoryId = await ownCategory.getAttribute('value')
  expect(ownCategoryId).toBeTruthy()
  await operator.locator('#products-filter select[name="category_id"]').selectOption(ownCategoryId!)
  await expect(rows(operator)).toHaveCount(6)
  const forgedUrl = operator.url().replace(encodeURIComponent(ownCategoryId!), encodeURIComponent(foreignCategoryId!))
  expect(forgedUrl).not.toBe(operator.url())
  await operator.goto(forgedUrl)
  await waitForLiveView(operator)
  await expect(rows(operator)).toHaveCount(0)
  await expect(operator.locator('#products-filter select[name="category_id"] option', { hasText: 'Пицца' })).toHaveCount(0)
})
