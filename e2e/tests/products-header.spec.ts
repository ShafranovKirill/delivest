import { expect, type Page } from '@playwright/test'
import { branchPage } from '../support/staff'
import { test } from '../support/test'
import { adminUrl, branchSlug } from '../support/env'

type Section = {
  path: string
  key: string
  toolbar: string
  title: string
  action?: string
}

const sections: Section[] = [
  { path: 'products', key: 'products', toolbar: 'products-toolbar', title: 'Товары', action: '#create-product' },
  { path: 'products/stops', key: 'stops', toolbar: 'stop-list-toolbar', title: 'Стоп-лист', action: '#stop-add-products' },
  { path: 'products/modifiers', key: 'modifiers', toolbar: 'modifiers-toolbar', title: 'Модификаторы', action: 'button[phx-click="new_group"]' },
  { path: 'products/tags', key: 'tags', toolbar: 'tags-toolbar', title: 'Теги', action: 'a[href$="/products/tags/new"]' },
  { path: 'products/collections', key: 'collections', toolbar: 'collections-toolbar', title: 'Подборки' },
]

const productNavigation = (page: Page) =>
  page.locator('#main-sidebar')

async function expectSectionPage(page: Page, section: Section) {
  const toolbar = page.locator(`main #${section.toolbar}.staff-page-toolbar`)
  const nav = productNavigation(page)
  const actions = section.key === 'products' || section.key === 'stops'
    ? page.getByRole('banner') : toolbar.locator('.staff-page-toolbar-actions')
  const selected = nav.locator(`#sidebar-product-section-tab-${section.key}`)

  if ((page.viewportSize()?.width ?? 1440) < 640) {
    await expect(page.getByRole('banner').getByRole('heading', { name: 'Меню' })).toBeVisible()
    const sectionNav = page.getByRole('banner').getByRole('navigation', { name: 'Разделы страницы' })
    await expect(sectionNav.getByRole('link')).toHaveCount(sections.length + 1)
    await expect(sectionNav.getByRole('link', { name: section.title, exact: true })).toHaveAttribute('aria-current', 'page')
  } else {
    await expect(page.getByRole('banner').getByRole('heading', { name: section.title, exact: true })).toBeVisible()
  }
  await expect(page.locator('main h1:not(.sr-only):visible')).toHaveCount(0)
  if (section.key === 'collections') await expect(toolbar).toHaveCount(0)
  else await expect(toolbar).toBeVisible()
  await expect(nav.locator('[id^="sidebar-product-section-tab-"]')).toHaveCount(sections.length + 1)
  await expect(selected).toHaveAttribute('aria-current', 'page')
  if (section.action) await expect(actions.locator(section.action)).toBeVisible()
  else await expect(toolbar.locator('.staff-page-toolbar-actions')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )).toBeLessThanOrEqual(1)
}

test('product tabs and page title render before JavaScript connects', async ({ browser, staff }) => {
  const authenticated = await staff('e2e_admin')
  const context = await browser.newContext({
    storageState: await authenticated.context().storageState(),
    javaScriptEnabled: false,
  })
  try {
    const page = await context.newPage()
    await page.goto(`${adminUrl}/staff/b/e2e/products/tags`)
    if (await page.locator('#branch-select-page').isVisible()) {
      await page.locator('#branch-select-table tbody').getByRole('row').filter({
        has: page.getByText('E2E', { exact: true }),
      }).getByRole('link', { name: 'Перейти' }).click()
    }
    const toolbar = page.locator('#tags-toolbar.staff-page-toolbar')
    await expect(page.locator('main h1:not(.sr-only):visible')).toHaveCount(0)
    await expect(page.getByRole('banner').getByRole('heading', { name: 'Теги' })).toBeVisible()
    await expect(toolbar).toBeVisible()
    await expect(productNavigation(page).locator('[id^="sidebar-product-section-tab-"]')).toHaveCount(sections.length + 1)
    await expect(productNavigation(page).locator('#sidebar-product-section-tab-tags')).toHaveAttribute('aria-current', 'page')
    await expect(toolbar.locator('.staff-page-toolbar-actions a[href$="/products/tags/new"]')).toBeVisible()
    await expect.poll(() => page.locator('#staff-header').evaluate(header =>
      Math.round(header.getBoundingClientRect().height),
    )).toBeGreaterThanOrEqual(48)
  } finally {
    await context.close()
  }
})

test('product filters keep their labels and geometry while Select connects', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 1440, height: 900 })
  let releaseApp!: () => void
  let releaseSelect!: () => void
  const appLoaded = new Promise<void>(resolve => { releaseApp = resolve })
  const selectLoaded = new Promise<void>(resolve => { releaseSelect = resolve })
  await page.route('**/assets/js/app.js*', async route => {
    await appLoaded
    await route.continue()
  })
  await page.route('**/assets/js/staff_select.js*', async route => {
    await selectLoaded
    await route.continue()
  })
  try {
    await page.goto(`${adminUrl}/staff/b/${branchSlug}/products`, { waitUntil: 'commit' })
    const category = page.locator('#product-products-category-id')
    const status = page.locator('#product-products-is-active')
    await expect(category).toBeVisible()
    await expect(status).toBeVisible()
    await expect(category.locator('option:checked')).toHaveText('Все категории')
    await expect(status.locator('option:checked')).toHaveText('Все статусы')
    await expect(page.locator('#product-products-category-id-trigger')).toHaveCount(0)
    const before = await Promise.all([category.boundingBox(), status.boundingBox()])
    const headerBefore = (await page.locator('#staff-header').boundingBox())!
    const contentBefore = (await page.locator('.staff-shell-content').boundingBox())!
    expect(Math.abs(contentBefore.y - (headerBefore.y + headerBefore.height))).toBeLessThanOrEqual(1)
    releaseApp()
    await page.locator('[data-phx-main].phx-connected').waitFor()
    const headerConnected = (await page.locator('#staff-header').boundingBox())!
    const contentConnected = (await page.locator('.staff-shell-content').boundingBox())!
    expect(Math.abs(contentConnected.y - (headerConnected.y + headerConnected.height))).toBeLessThanOrEqual(1)
    expect(Math.abs(contentConnected.y - contentBefore.y)).toBeLessThanOrEqual(1)
    releaseSelect()
    const triggers = [page.locator('#product-products-category-id-trigger'), page.locator('#product-products-is-active-trigger')]
    await expect(triggers[0]).toContainText('Все категории')
    await expect(triggers[1]).toContainText('Все статусы')
    for (const [index, trigger] of triggers.entries()) {
      const after = await trigger.boundingBox()
      expect(after).not.toBeNull()
      expect(before[index]).not.toBeNull()
      for (const edge of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(after![edge] - before[index]![edge])).toBeLessThanOrEqual(1)
      }
    }
  } finally {
    releaseApp()
    releaseSelect()
  }
})

test('all product sections keep selected local navigation and actions', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 1440, height: 900 })
  await branchPage(page, sections[0].path)
  const initialTabs = await productNavigation(page).locator('[id^="sidebar-product-section-tab-"]').evaluateAll(elements =>
    elements.map(element => element.id))
  for (const section of sections) {
    await productNavigation(page).locator(`#sidebar-product-section-tab-${section.key}`).click()
    await expectSectionPage(page, section)
    await expect(page).toHaveURL(new RegExp(`/staff/b/e2e/${section.path}$`))
    const tabs = await productNavigation(page).locator('[id^="sidebar-product-section-tab-"]').evaluateAll(elements =>
      elements.map(element => element.id))
    expect(tabs).toEqual(initialTabs)
  }

  await branchPage(page, 'products/modifiers')
  await page.locator('main #modifiers-toolbar .staff-page-toolbar-actions button[phx-click="new_group"]').click()
  await expect(page.locator('#group-form')).toBeVisible()

  await branchPage(page, 'products/tags')
  await page.locator('main #tags-toolbar .staff-page-toolbar-actions a[href$="/products/tags/new"]').click()
  await expect(page.locator('#product-tag-form')).toBeVisible()
})

test('collections open separate popular and recommended settings', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await branchPage(page, 'products/collections')
  await expect(page.locator('#collections-popular a[href$="/menu/popular"]')).toBeVisible()
  await expect(page.locator('#collections-suggested a[href$="/products/suggested"]')).toBeVisible()

  await page.locator('#collections-popular a').click()
  await expect(productNavigation(page).locator('#sidebar-product-section-tab-collections')).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('banner').getByRole('heading', { name: 'Популярные товары' })).toBeVisible()
  await expect(page.locator('#collections-tab-suggested')).toHaveCount(0)
  await expect(page.locator('#popular-toolbar button[form="popular-settings"]')).toBeVisible()

  await page.getByRole('banner').getByRole('link', { name: 'Назад' }).click()
  await expect(page.locator('#collections-suggested a[href$="/products/suggested"]')).toBeVisible()
  await page.locator('#collections-suggested a').click()
  await expect(productNavigation(page).locator('#sidebar-product-section-tab-collections')).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('banner').getByRole('heading', { name: 'Рекомендуемые' })).toBeVisible()
  await expect(page.locator('#collections-tab-popular')).toHaveCount(0)
  await expect(page.locator('#suggested-add-products')).toBeVisible()
  await page.getByRole('banner').getByRole('link', { name: 'Назад' }).click()
  await expect(page.locator('#collections-popular a[href$="/menu/popular"]')).toBeVisible()
})

test('product actions and query survive page navigation', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 1440, height: 900 })
  await branchPage(page, 'products?search=header')
  await expectSectionPage(page, sections[0])
  await expect(page.locator('main #products-filter')).toBeVisible()
  await expect(page.getByRole('banner').locator('#create-product')).toBeVisible()
  await expect(page.locator('#products-filter button[type="submit"]')).toHaveCount(0)
  const more = page.locator('main #product-more-actions')
  await more.locator(':scope > summary').focus()
  await page.keyboard.press('Enter')
  await expect(more).toHaveAttribute('open', '')
  await expect(more.locator('#product-operations-link')).toBeVisible()
  await expect(more.locator('#bulk-add-products')).toBeVisible()
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )).toBeLessThanOrEqual(1)

  await page.locator('#product-operations-link').click()
  await expect(page).toHaveURL(/\/products\/operations\?.*search=header/)
  await expect(page.locator('#copy-preview-form')).toBeVisible()
  await page.locator('#product-operations-back').click()
  await expect(page).toHaveURL(/\/products\?.*search=header/)

  await page.locator('#create-product').click()
  await expect(page).toHaveURL(/\/products\/new\?.*search=header/)
  await expect(page.locator('#product-edit-page #product-form')).toBeVisible()
  await expect(page.locator('button[type=submit][form=product-form]')).toBeVisible()
  await page.locator('#staff-header a.staff-header-back[aria-label="Товары"]').click()
  await expect(page).toHaveURL(/\/products\?.*search=header/)
})

test('mobile keeps selected product tab visible in local navigation', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 390, height: 844 })
  for (const section of sections) {
    await branchPage(page, section.path)
    await expectSectionPage(page, section)
  }
  await branchPage(page, 'products')
  await page.locator('#product-more-actions > summary').click()
  await expect(page.locator('#product-more-actions #product-operations-link')).toBeVisible()
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )).toBeLessThanOrEqual(1)
  const nav = page.getByRole('banner').getByRole('navigation', { name: 'Разделы страницы' })
  await expect(nav.getByRole('link')).toHaveCount(sections.length + 1)
  await expect(nav.getByRole('link').first()).toBeInViewport()
  await expect.poll(() => nav.evaluate(element => element.scrollWidth - element.clientWidth)).toBeGreaterThan(0)
  await nav.evaluate(element => element.scrollTo({ left: element.scrollWidth, behavior: 'instant' }))
  await expect(nav.getByRole('link').last()).toBeInViewport()
  await nav.evaluate(element => element.scrollTo({ left: 0, behavior: 'instant' }))
  await expect(nav.getByRole('link').first()).toBeInViewport()
  await page.getByRole('banner').locator('#create-product').click()
  await expect(page).toHaveURL(/\/products\/new(?:\?|$)/)
  await expect(page.locator('#product-edit-page #product-form')).toBeVisible()
  await expect(page.locator('#staff-header a.staff-header-back[aria-label="Товары"]')).toBeVisible()
})

test('sidebar accordion and compact icon rail keep the navigation row', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 390, height: 844 })
  await branchPage(page, 'products')
  const navigation = page.locator('#staff-context-navigation')
  const mobileNav = page.getByRole('banner').getByRole('navigation', { name: 'Разделы страницы' })
  const header = page.locator('#staff-header')

  await expect(mobileNav).toBeVisible()
  await expect(mobileNav.getByRole('link')).toHaveCount(sections.length + 1)
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect.poll(async () => (await mobileNav.boundingBox())?.y).toBeGreaterThanOrEqual(0)
  await expect.poll(async () => (await header.boundingBox())?.y).toBe(0)
  await page.screenshot({ path: test.info().outputPath('navigation-mobile.png'), animations: 'disabled' })

  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 1080 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(navigation).toBeHidden()
    await expect.poll(async () => (await header.boundingBox())?.height).toBeGreaterThanOrEqual(48)
    await expect(page.locator('#main-sidebar #sidebar-product-section-tab-products')).toBeVisible()
    await expect(page.locator('#main-sidebar #sidebar-product-section-tab-products')).toHaveAttribute('aria-current', 'page')
    expect(await page.evaluate(() => {
      const ids = [...document.querySelectorAll('#main-sidebar [id], #staff-context-navigation [id]')]
        .map(element => element.id)
      return ids.filter((id, index) => ids.indexOf(id) !== index)
    })).toEqual([])
    const main = await page.locator('#main-sidebar').boundingBox()
    const parent = await page.locator('#sidebar-group-menu-toggle').boundingBox()
    const child = await page.locator('#sidebar-product-section-tab-products').boundingBox()
    expect(child!.y).toBeGreaterThanOrEqual(parent!.y + parent!.height)
    expect(child!.x).toBeGreaterThan(parent!.x)
    expect(child!.x + child!.width).toBeLessThanOrEqual(main!.x + main!.width)
    const content = await page.locator('main > div').boundingBox()
    expect(content!.x).toBeLessThanOrEqual(main!.x + main!.width + 32)
    expect(content!.x + content!.width).toBeGreaterThan(width - 40)
  }
  await expect(page.locator('#sidebar-group-menu')).toHaveAttribute('open', '')
  await page.locator('#sidebar-group-menu-toggle').click()
  await expect(page.locator('#sidebar-product-section-tab-products')).toBeHidden()
  await page.locator('#products-filter input[name="search"]').fill('Пепперони')
  await expect(page).toHaveURL(/search=/)
  await expect(page.locator('#sidebar-group-menu')).not.toHaveAttribute('open', '')
  await expect(page.locator('#sidebar-product-section-tab-products')).toBeHidden()
  await page.locator('#products-filter input[name="search"]').fill('')
  await expect.poll(() => new URL(page.url()).searchParams.has('search')).toBe(false)
  await page.locator('#sidebar-group-menu-toggle').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#sidebar-product-section-tab-products')).toBeVisible()
  await page.locator('#sidebar-group-delivery-toggle').click()
  await expect(page.locator('#sidebar-group-delivery')).toHaveAttribute('open', '')
  await expect(page.locator('#sidebar-section-nav-couriers')).toBeVisible()
  await expect(page.locator('#sidebar-group-menu')).toHaveAttribute('open', '')
  await page.locator('#products-filter input[name="search"]').fill('Пепперони')
  await expect(page).toHaveURL(/search=/)
  await expect(page.locator('#sidebar-group-delivery')).toHaveAttribute('open', '')
  await expect(page.locator('#sidebar-group-menu')).toHaveAttribute('open', '')
  await page.locator('#products-filter input[name="search"]').fill('')
  await expect.poll(() => new URL(page.url()).searchParams.has('search')).toBe(false)
  await page.locator('#sidebar-group-delivery-toggle').click()
  await expect(page.locator('#sidebar-section-nav-deliveries')).toBeHidden()
  await expect(page.locator('#sidebar-section-nav-couriers')).toBeHidden()
  await page.screenshot({ path: test.info().outputPath('navigation-desktop-accordion.png'), animations: 'disabled' })

  await page.locator('#header-sidebar-toggle').click()
  await expect(page.locator('#main-sidebar')).toBeVisible()
  await expect(page.locator('#sidebar-product-section-tab-products')).toBeHidden()
  await expect(navigation).toBeVisible()
  await expect(navigation.locator('a svg').first()).toBeVisible()
  await expect.poll(async () => (await page.locator('#main-sidebar').boundingBox())?.width).toBeCloseTo(57.6, 1)
  await expect.poll(async () => (await navigation.boundingBox())?.x).toBeGreaterThanOrEqual((await header.boundingBox())!.x)
  await expect.poll(async () => (await navigation.boundingBox())?.width).toBeLessThanOrEqual((await header.boundingBox())!.width)
  await expect.poll(async () => {
    const tab = (await navigation.locator('a[aria-current="page"]').boundingBox())!
    const head = (await header.boundingBox())!
    return Math.abs(head.y + head.height - tab.y - tab.height - 8)
  }).toBeLessThanOrEqual(1)
  await page.screenshot({ path: test.info().outputPath('navigation-desktop-icon-sidebar.png'), animations: 'disabled' })
  await page.locator('#header-sidebar-toggle').click()
  await expect(page.locator('#main-sidebar')).toBeVisible()
  await expect(navigation).toBeHidden()

  await page.locator('#sidebar-group-delivery-toggle').click()
  await page.locator('#sidebar-section-nav-deliveries').click()
  await expect(page).toHaveURL(/\/deliveries$/)
  await expect(page.locator('#sidebar-group-delivery')).toHaveAttribute('open', '')
  const deliveryNav = page.locator('#sidebar-staff-section-navigation')
  await expect(deliveryNav.locator('a')).toHaveCount(2)
  await expect(page.locator('#sidebar-section-nav-deliveries')).toBeVisible()
  await expect(page.locator('#sidebar-section-nav-couriers')).toBeVisible()
  await expect(deliveryNav.locator('a[href$="/delivery/zones"]')).toHaveCount(0)
  await branchPage(page, 'delivery/zones')
  const title = page.locator('#staff-header h1#staff-header-page-title')
  await expect(title).toBeVisible()
  await expect(title).toHaveText('Зоны доставки')
  await expect(page.locator('#staff-header h1, main h1')).toHaveCount(1)
  await expect(page.locator('main').getByRole('link', { name: 'Назад' })).toHaveCount(0)
  const branchSettings = page.locator('#main-sidebar').getByRole('link', { name: 'Филиалы', exact: true })
  await expect(branchSettings).toBeVisible()
  await expect(branchSettings).toHaveAttribute('href', '/staff/branches')
  await expect(branchSettings).toHaveAttribute('aria-current', 'page')
})

test('row menu cancels a cold open and keeps the native menu when the module fails', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await branchPage(page, 'products')
  const trigger = page.locator('#products [id^="product-row-more-"]').first()
  const sourceId = await trigger.getAttribute('aria-controls')
  const source = page.locator(`[id="${sourceId}"]`)
  const popup = page.locator(`[id="${sourceId}-popup"]`)
  let finishRequest!: () => void
  const paused = new Promise<void>(resolve => { finishRequest = resolve })
  await page.route('**/assets/js/staff_menus.js', async route => {
    await paused
    await route.abort()
  })
  const requested = page.waitForRequest('**/assets/js/staff_menus.js')
  await trigger.focus()
  await trigger.press('ArrowDown')
  await requested
  await page.keyboard.press('Escape')
  finishRequest()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await expect(popup).toHaveCount(0)
  await trigger.click()
  await expect(source).toBeVisible()
  await expect(source.getByRole('menuitem').first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(source).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('product row actions open from the right edge without clipping', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 720, height: 900 })
  await branchPage(page, 'products')
  const more = page.locator('#product-more-actions')
  await more.locator(':scope > summary').click()
  const disclosure = more.locator('details.product-columns-disclosure')
  await disclosure.locator('summary').click()
  const columns = page.locator('#products-columns input.staff-checkbox')
  await expect(columns).toHaveCount(11)
  for (const column of await columns.all()) {
    if (!(await column.isChecked())) await column.check()
    await expect(more).toHaveAttribute('open', '')
    await expect(disclosure).toHaveAttribute('open', '')
  }
  for (const column of await columns.all()) {
    if (await column.getAttribute('data-column') !== 'price') await column.uncheck()
    await expect(more).toHaveAttribute('open', '')
  }
  await expect(page.locator('#products-table th[data-column="name"]')).toBeHidden()
  await expect(page.locator('#products-table th[data-column="price"]')).toBeVisible()
  await expect(page.locator('#products-columns input[data-column="price"]')).toBeDisabled()
  for (const column of await columns.all()) {
    if (!(await column.isChecked())) await column.check()
    await expect(disclosure).toHaveAttribute('open', '')
  }
  await expect(page.locator('#products-table th[data-column="name"]')).toBeVisible()
  if (await more.getAttribute('open') !== null) await more.locator(':scope > summary').click()
  await expect(more).not.toHaveAttribute('open', '')
  const availableRow = page.locator('tbody#products tr[id]').filter({
    has: page.getByRole('button', { name: /^Доступен/ })
  }).first()
  await expect(availableRow).toBeVisible()
  const row = page.locator(`#${await availableRow.getAttribute('id')}`)
  const priceCenters = await page.evaluate(rowId => {
    const header = document.querySelector('#products-table thead th[data-column="price"] a')
    const value = document.getElementById(rowId ?? '')?.querySelector('td[data-column="price"] > div')
    if (!header || !value) throw new Error('Price header or value is missing')
    const textCenter = (element: Element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
      let node: Node | null
      while ((node = walker.nextNode())) {
        const content = node.textContent ?? ''
        const text = content.trim()
        if (!text) continue
        const start = content.indexOf(text)
        const range = document.createRange()
        range.setStart(node, start)
        range.setEnd(node, start + text.length)
        const rect = range.getBoundingClientRect()
        return rect.left + rect.width / 2
      }
      throw new Error('Price text is missing')
    }
    return { header: textCenter(header), value: textCenter(value) }
  }, await row.getAttribute('id'))
  expect(Math.abs(priceCenters.header - priceCenters.value)).toBeLessThanOrEqual(1)
  const moreActions = row.locator('[id^="product-row-more-"]')
  await expect(moreActions).toBeVisible()
  await expect(moreActions).toHaveAttribute('aria-label', /Действия для товара/)
  const initialX = (await moreActions.boundingBox())!.x
  expect(initialX).toBeGreaterThanOrEqual(0)
  expect(initialX).toBeLessThan(720)
  const scroller = row.locator('xpath=ancestor::table/parent::*')
  await scroller.evaluate(element => { element.scrollLeft = element.scrollWidth })
  await expect.poll(() => scroller.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)
  await expect.poll(async () => Math.abs(Math.round((await moreActions.boundingBox())!.x - initialX))).toBeLessThanOrEqual(1)
  await moreActions.click()
  const menu = page.getByRole('menu', { name: await moreActions.getAttribute('aria-label') || '' })
  await expect(menu).toBeVisible()
  const menuBox = await menu.boundingBox()
  expect(menuBox).not.toBeNull()
  expect(menuBox!.x).toBeGreaterThanOrEqual(0)
  expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(720)
  await expect(menu.getByRole('menuitem', { name: /^Редактировать/ })).toBeVisible()
  await expect(menu.getByRole('menuitem', { name: /^Удалить/ })).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('product-actions-720.png'), animations: 'disabled' })
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await moreActions.focus()
  await page.keyboard.press('Tab')
  const following = await page.evaluateHandle(() => document.activeElement)
  await moreActions.click()
  await expect(menu).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(menu).toBeHidden()
  expect(await following.evaluate(element => element === document.activeElement)).toBe(true)
  const stop = row.locator('td[data-label="Стоп-лист"]')
  await stop.getByRole('button', { name: /^Доступен/ }).click()
  await page.getByRole('menuitem', { name: 'В стоп-лист до конца дня' }).click()
  await expect(stop.getByRole('button', { name: /^В стоп-листе/ })).toBeVisible()
  await stop.getByRole('button', { name: /^В стоп-листе/ }).click()
  await page.getByRole('menuitem', { name: 'Убрать из стоп-листа' }).click()
  await expect(stop.getByRole('button', { name: /^Доступен/ })).toBeVisible()
  await moreActions.click()
  await menu.getByRole('menuitem', { name: /^Редактировать/ }).click()
  await expect(page).toHaveURL(/\/products\/[^/]+\/edit/)
})

for (const width of [1440, 390]) {
  test(`product selection is available on the list at width ${width}`, async ({ staff }) => {
    const page = await staff('e2e_admin')
    await page.setViewportSize({ width, height: 900 })
    await branchPage(page, 'products')
    const row = page.locator('tbody#products tr[id]').first()
    if (width === 390) {
      await row.locator('.staff-row-details > summary').click()
      await expect(row.locator('td[data-column="column-8"]')).toBeVisible()
      await row.locator('.staff-row-details > summary').click()
    }
    const boxes = page.locator('input[type="checkbox"][form="product-selection"]')
    await expect(boxes.first()).toBeVisible()
    await expect(row.locator('td').first()).toBeVisible()
    await expect(row.locator('[id^="product-row-more-"]')).toBeVisible()
    const checkbox = row.locator('input[type="checkbox"][form="product-selection"]')
    await expect(checkbox).toBeVisible()
    await checkbox.check()
    await expect(page.locator('#product-selection-bar')).toBeVisible()
    await page.locator('#product-selection-bar-clear').click()
    await expect(page.locator('#product-selection-bar')).toHaveCount(0)
    await expect(checkbox).not.toBeChecked()
    await expect(checkbox).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('product-selection.png'), animations: 'disabled' })
  })
}
