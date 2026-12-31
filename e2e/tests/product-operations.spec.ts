import { readFile } from 'node:fs/promises'
import { test, expect } from '../support/test'
import { adminUrl } from '../support/env'

const sourceSlug = 'e2e-pagination'
const targetSlug = 'e2e-pagination-other'
const operationsUrl = (slug: string) => `${adminUrl}/staff/b/${slug}/products/operations`
const productsUrl = (slug: string) => `${adminUrl}/staff/b/${slug}/products`
const productRows = (page: import('@playwright/test').Page) => page.locator('tbody#products tr[id]')

const previewCounts = async (page: import('@playwright/test').Page) => {
  const preview = page.locator('#operations-preview')
  const count = async (label: string) => {
    const badge = preview.getByText(new RegExp(`^${label} \\d+$`))
    const text = await badge.innerText()
    return Number(text.slice(label.length).trim())
  }
  return {
    created: await count('Новых'),
    matched: await count('Совпадений'),
    errors: await count('Ошибок'),
  }
}

const expectResult = async (page: import('@playwright/test').Page, created: number, updated: number, skipped: number) => {
  await expect(page.locator('#operations-result')).toContainText(`Создано: ${created}, обновлено: ${updated}, пропущено: ${skipped}`)
}

test('product operations copy idempotently and round-trip a downloaded workbook', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.goto(operationsUrl(sourceSlug))
  await expect(page.locator('#copy-preview-form')).toBeVisible()
  await page.locator('#copy-preview-form select[name="target_branch_id"]').selectOption({ label: 'E2E Pagination Other' })
  await page.locator('#copy-preview-form button[type="submit"]').click()
  await expect(page.getByRole('alert')).toContainText('категория недоступна')

  await page.goto(`${productsUrl(sourceSlug)}?page=1&page_size=20&order_by%5B%5D=name&order_directions%5B%5D=asc`)
  await expect(productRows(page)).toHaveCount(20)
  await expect(productRows(page).first().locator('td[data-column="name"] a')).toHaveText('Pagination 01')
  await expect(productRows(page).last().locator('td[data-column="name"] a')).toHaveText('Pagination 20')
  const ids = await page.locator('tbody#products input[name="ids[]"]').evaluateAll(inputs =>
    inputs.map(input => (input as HTMLInputElement).value),
  )
  expect(ids).toHaveLength(20)
  const selection = new URLSearchParams()
  ids.forEach(id => selection.append('ids[]', id))
  const selectedOperationsUrl = `${operationsUrl(sourceSlug)}?${selection}`
  await page.goto(selectedOperationsUrl)
  await expect(page.locator('#copy-preview-form')).toContainText('Выбрано товаров: 20')
  await page.locator('#copy-preview-form select[name="target_branch_id"]').selectOption({ label: 'E2E Pagination Other' })
  await page.locator('#copy-preview-form button[type="submit"]').click()

  const firstCopy = await previewCounts(page)
  expect(firstCopy.created + firstCopy.matched).toBe(20)
  expect(firstCopy.errors).toBe(0)
  await page.locator('#operations-apply-form button[type="submit"]').click()
  await expectResult(page, firstCopy.created, 0, firstCopy.matched)

  await page.goto(`${productsUrl(sourceSlug)}?page=1&page_size=20`)
  await expect(productRows(page)).toHaveCount(20)
  await page.goto(`${productsUrl(sourceSlug)}?page=2&page_size=20`)
  await expect(productRows(page)).toHaveCount(1)

  await page.goto(selectedOperationsUrl)
  await page.locator('#copy-preview-form select[name="target_branch_id"]').selectOption({ label: 'E2E Pagination Other' })
  await page.locator('#copy-preview-form button[type="submit"]').click()
  await expect(previewCounts(page)).resolves.toEqual({ created: 0, matched: 20, errors: 0 })
  await page.locator('#operations-apply-form button[type="submit"]').click()
  await expectResult(page, 0, 0, 20)

  await page.goto(`${productsUrl(targetSlug)}?page=1&page_size=20`)
  await expect(productRows(page)).toHaveCount(20)
  await page.goto(`${productsUrl(targetSlug)}?page=2&page_size=20`)
  await expect(productRows(page)).toHaveCount(1)

  await page.goto(operationsUrl(targetSlug))
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#workbook-export').getByRole('link', { name: 'Скачать .xlsx' }).click(),
  ])
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/)
  const workbook = await readFile(await download.path())
  expect(workbook.length).toBeGreaterThan(0)

  await page.locator('#workbook-upload-form input[type="file"]').setInputFiles({
    name: 'roundtrip.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: workbook,
  })
  await expect(page.locator('#workbook-import')).toContainText('roundtrip.xlsx')
  await page.locator('#workbook-upload-form button[type="submit"]').click()
  await expect(previewCounts(page)).resolves.toEqual({ created: 0, matched: 21, errors: 0 })
  await page.locator('#operation-row-2 select').selectOption('update')
  await page.locator('#operations-apply-form button[type="submit"]').click()
  await expectResult(page, 0, 1, 20)

  await page.goto(`${productsUrl(targetSlug)}?page=2&page_size=20`)
  await expect(productRows(page)).toHaveCount(1)
})
