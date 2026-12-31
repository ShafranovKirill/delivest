import { expect, type Page } from '@playwright/test'
import { adminUrl, branchSlug } from '../support/env'
import { branchPage } from '../support/staff'
import { test } from '../support/test'

async function expectPageFrame(page: Page, heading: number | string) {
  await expect.poll(() => page.locator('#staff-header').evaluate((header) =>
    Math.round(header.getBoundingClientRect().height),
  )).toBeGreaterThanOrEqual(48)
  if (typeof heading === 'string') {
    const title = page.locator('#staff-header h1#staff-header-page-title')
    await expect(title).toBeVisible()
    await expect(title).toHaveText(heading)
    await expect(page.locator('#staff-header h1, main h1')).toHaveCount(1)
  } else {
    await expect(page.locator('#staff-header h1#staff-header-page-title')).toBeVisible()
    await expect(page.locator('main h1:not(.sr-only):visible')).toHaveCount(heading)
  }
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )).toBeLessThanOrEqual(1)
}

test('client title and action remain available in the header and page content', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.goto(`${adminUrl}/staff/clients`)
  await page.locator('[data-phx-main].phx-connected').waitFor()

  await expect(page.locator('#staff-header-page-title')).toHaveText('Список клиентов')
  await expect(page.locator('main #clients-toolbar .staff-page-toolbar-actions').getByRole('link', { name: 'Создать клиента' })).toBeVisible()
  await expectPageFrame(page, 0)
})

test('staff page navigation and actions are present in the initial HTML', async ({ browser, staff }) => {
  const authenticated = await staff('e2e_admin')
  const context = await browser.newContext({
    storageState: await authenticated.context().storageState(),
    javaScriptEnabled: false,
    viewport: { width: 390, height: 844 },
  })
  try {
    const page = await context.newPage()
    await page.goto(`${adminUrl}/staff/branches/${branchSlug}/edit`)
    await expect(page.locator('#settings-navigation [aria-current="page"]')).toHaveCount(1)
    await page.locator('#staff-title-picker > summary').click()
    await expect(page.locator('#settings-navigation [aria-current="page"]')).toBeVisible()
    await expectPageFrame(page, 'Настройки филиала')

    await page.goto(`${adminUrl}/staff/b/${branchSlug}/orders`)
    await page.locator('main #order-status-select').click()
    await expect(page.locator('main #orders-filters #order-status-tabs [aria-current="page"]')).toBeVisible()
    await expectPageFrame(page, 0)

    await page.goto(`${adminUrl}/staff/clients`)
    await expect(page.locator('#staff-header-page-title')).toHaveText('Список клиентов')
    await expect(page.locator('main #clients-toolbar .staff-page-toolbar-actions').getByRole('link', { name: 'Создать клиента' })).toBeVisible()
    await expectPageFrame(page, 0)
  } finally {
    await context.close()
  }
})

test('mobile settings and order navigation stay in the global header', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`${adminUrl}/staff/branches/${branchSlug}/edit`)
  await page.locator('[data-phx-main].phx-connected').waitFor()

  const settings = page.locator('.staff-header-title-wrap .staff-header-title-picker')
  await expect(settings.locator('summary')).toBeVisible()
  await expect(page.locator('#branch-content-navigation')).toBeVisible()
  await expect(settings.locator('[aria-current="page"]')).toHaveCount(1)
  await expectPageFrame(page, 'Настройки филиала')

  await branchPage(page, 'orders')
  const orders = page.locator('#staff-context-navigation #staff-section-navigation')
  await expect(orders.locator('[aria-current="page"]')).toHaveCount(1)
  await expect(page.locator('main #orders-filters #order-status-tabs')).toBeVisible()
  await expect(page.locator('#main-sidebar #order-status-tabs, #main-sidebar #sidebar-order-status-tabs, #staff-context-navigation #order-status-tabs')).toHaveCount(0)
  await expect(page.locator('#sidebar-group-orders a[href*="status="], #staff-context-navigation a[href*="status="]')).toHaveCount(0)
  await page.locator('main #order-status-select').click()
  await page.locator('[data-action-id="order-status-tab-cancelled"]').click()
  await expect(page).toHaveURL(/status=cancelled/)
  await expect(page.locator('main #order-status-tab-cancelled')).toBeHidden()
  await expect(page.locator('main #order-status-tab-cancelled')).toHaveAttribute('aria-current', 'page')
  await expect(orders.locator('[aria-current="page"]')).toHaveCount(1)
  await expectPageFrame(page, 0)
})

test('orders keep their authorized sections in the shared navigation on direct links', async ({ staff }) => {
  const page = await staff('e2e_admin')
  const mobileNavigation = page.locator('#staff-context-navigation #staff-section-navigation')

  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto(`${adminUrl}/staff/b/${branchSlug}/orders`)
    await page.locator('[data-phx-main].phx-connected').waitFor()
    const navigation = width >= 720
      ? page.locator('#main-sidebar #sidebar-staff-section-navigation')
      : mobileNavigation
    await expect(navigation).toBeVisible()
    if (width < 720) {
      await expect.poll(async () => {
        const tab = (await navigation.locator('a[aria-current="page"]').boundingBox())!
        const head = (await page.locator('#staff-header').boundingBox())!
        return Math.abs(head.y + head.height - tab.y - tab.height - 8)
      }).toBeLessThanOrEqual(1)
    }
    const allOrders = navigation.locator('a[href$="/orders"]').first()
    const newOrder = navigation.locator('a[href$="/orders/new"]').first()
    const pos = navigation.locator('a[href$="/pos"]').first()
    await expect(allOrders).toHaveAttribute('aria-current', 'page')
    await expect(newOrder).toHaveAttribute('href', `/staff/b/${branchSlug}/orders/new`)
    await expect(pos).toHaveAttribute('href', `/staff/b/${branchSlug}/pos`)
    const firstThree = await navigation.locator('a').evaluateAll(links =>
      links.slice(0, 3).map(link => link.getAttribute('href')),
    )
    expect(firstThree).toEqual([`/staff/b/${branchSlug}/orders`, `/staff/b/${branchSlug}/orders/new`, `/staff/b/${branchSlug}/pos`])
    await expect.poll(() => page.evaluate(() =>
      document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )).toBeLessThanOrEqual(1)
    if (width === 390) {
      const colors = []
      for (const theme of ['light', 'dark']) {
        colors.push(await navigation.evaluate((element, selectedTheme) => {
          document.documentElement.dataset.theme = selectedTheme
          const active = element.querySelector('[aria-current="page"]')!
          const inactive = element.querySelector('a:not([aria-current])')!
          return {
            background: getComputedStyle(element.parentElement!).backgroundColor,
            active: getComputedStyle(active).color,
            underline: getComputedStyle(active, '::after').backgroundColor,
            inactiveUnderline: getComputedStyle(inactive, '::after').backgroundColor,
            underlineWidth: getComputedStyle(active, '::after').height,
            underlineBottom: active.getBoundingClientRect().bottom,
            navigationBottom: element.getBoundingClientRect().bottom,
          }
        }, theme))
      }
      expect(colors[0]).not.toEqual(colors[1])
      for (const color of colors) {
        expect(color.underline).not.toBe(color.inactiveUnderline)
        expect(color.underlineWidth).toBe('2px')
        expect(color.underlineBottom).toBeLessThanOrEqual(color.navigationBottom + 1)
      }
    }
  }

  const navigation = mobileNavigation
  const allOrders = navigation.locator('a[href$="/orders"]').first()
  const newOrder = navigation.locator('a[href$="/orders/new"]').first()
  const pos = navigation.locator('a[href$="/pos"]').first()
  await newOrder.click()
  await expect(page).toHaveURL(`${adminUrl}/staff/b/${branchSlug}/orders/new`)
  await expect(newOrder).toHaveAttribute('aria-current', 'page')
  await allOrders.click()
  await expect(page).toHaveURL(`${adminUrl}/staff/b/${branchSlug}/orders`)
  await expect(allOrders).toHaveAttribute('aria-current', 'page')

  await pos.click()
  await expect(page).toHaveURL(`${adminUrl}/staff/b/${branchSlug}/pos`)
  await expect(pos).toHaveAttribute('aria-current', 'page')
})

test('closing order details restores the list position and the original action', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 1440, height: 700 })
  await page.goto(`${adminUrl}/staff/b/${branchSlug}/orders?period=all`)
  await page.locator('[data-phx-main].phx-connected').waitFor()

  for (const selector of ['[id^="order-view-"]', '[id^="order-open-"]']) {
    const open = page.locator('#orders article').nth(5).locator(selector)
    await open.scrollIntoViewIfNeeded()
    const id = await open.getAttribute('id')
    const position = await page.evaluate(() => window.scrollY)
    expect(position).toBeGreaterThan(0)

    await open.click()
    await expect(page.locator('#order-slideover-sheet')).toHaveAttribute('data-open', 'true')
    const close = page.locator('#order-slideover-sheet [data-sheet-close]')
    await expect(close).toHaveAttribute('aria-label', 'Закрыть')
    await expect(close).toBeFocused()
    await close.click()
    await expect(page).toHaveURL(`${adminUrl}/staff/b/${branchSlug}/orders?period=all`)
    await expect(page.locator(`#${id}`)).toBeFocused()
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThanOrEqual(position - 2)
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThanOrEqual(position + 2)
  }
})

test('operator and kitchen can return to their filtered queue with the same order focused', async ({ staff }) => {
  for (const login of ['e2e_operator', 'e2e_kitchen']) {
    const page = await staff(login)
    await page.setViewportSize({ width: 390, height: 844 })
    await branchPage(page, 'orders?period=all&receiving=pickup')
    const first = page.locator('#orders [data-order-open][title]').first()
    const number = await first.getAttribute('title')
    if (!number) throw new Error('The pickup order has no order number')
    const search = page.locator('#orders-search')
    await search.fill(number)
    await expect.poll(() => new URL(page.url()).searchParams.get('search')).toBe(number)
    const filtered = page.url()
    const opener = page.locator('#orders [data-order-open]').and(page.getByTitle(number, { exact: true }))
    await opener.click()
    const sheet = page.locator('#shown-order')
    await expect(sheet).toBeVisible()
    if (login === 'e2e_kitchen') {
      await expect(sheet.locator('form[phx-change="update_payment"]')).toHaveCount(0)
      await expect(sheet.locator('a[href*="/edit"]')).toHaveCount(0)
    }
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(filtered)
    await expect(search).toHaveValue(number)
    await expect(opener).toBeFocused()
  }
})

test('orders toolbar keeps the control order on one or two rows and in fullscreen', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 1280, height: 800 })
  await branchPage(page, 'orders')

  const orders = page.locator('#orders-page')
  const toolbar = orders.locator('#orders-filters')
  const filters = toolbar.locator('#orders-extra-filters > summary')
  const status = toolbar.locator('#order-status-select')
  const fullscreen = toolbar.locator('#orders-fullscreen')
  const newOrder = toolbar.getByRole('link', { name: 'Новый заказ' })
  await expect(orders.locator('h1:not(.sr-only):visible')).toHaveCount(0)
  await expect(orders.locator('#receipt-alerts, #orders-sort-urgency, #orders-sort-time')).toHaveCount(0)
  await page.locator('#orders').evaluate(element => { element.style.minHeight = '200vh' })

  const pick = async (id: string, value: string) => {
    const source = toolbar.locator('#' + id)
    const label = await source.locator('option[value="' + value + '"]').textContent()
    await toolbar.locator('#' + id + '-trigger').click()
    await toolbar.locator('#' + id + '-picker').getByRole('option', { name: label!.trim(), exact: true }).click()
  }

  const expectToolbarAligned = async (stuck = false) => {
    await expect.poll(async () => {
      const toolbarBox = await toolbar.boundingBox()
      const pageBox = await orders.boundingBox()
      const stickyTop = await toolbar.evaluate(element => parseFloat(getComputedStyle(element).top))
      const headerBox = await page.locator('#staff-header').boundingBox()
      return Boolean(toolbarBox && pageBox &&
        headerBox && Math.abs(stickyTop - headerBox.height) <= 1 &&
        (stuck ? Math.abs(toolbarBox.y - stickyTop) <= 1 : toolbarBox.y >= stickyTop - 1) &&
        Math.abs(toolbarBox.x - pageBox.x) <= 1 &&
        Math.abs(toolbarBox.x + toolbarBox.width - pageBox.x - pageBox.width) <= 1)
    }).toBe(true)
  }

  for (const width of [1440, 768, 640, 390, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
    await expectToolbarAligned()
    if (width < 720) {
      await expect.poll(() => page.locator('.staff-shell-content').evaluate((element) =>
        getComputedStyle(element).marginLeft,
      )).toBe('0px')
    }
    await expect.poll(() => newOrder.evaluate((element) =>
      element.getBoundingClientRect().right <= window.innerWidth,
    )).toBe(true)
    const controls = [toolbar.locator('#orders-search'), toolbar.locator('#orders-period-trigger'), status, filters, fullscreen, newOrder]
    const boxes = await Promise.all(controls.map(control => control.boundingBox()))
    const centers = boxes.map(box => {
      expect(box).not.toBeNull()
      return box!.y + box!.height / 2
    })
    const orderedHorizontally = (start: number, end: number) => {
      for (let index = start; index < end; index++) expect(boxes[index]!.x).toBeLessThan(boxes[index + 1]!.x)
    }
    const sameRow = (values: number[]) => expect(Math.max(...values) - Math.min(...values)).toBeLessThan(4)
    if (width === 1440) {
      sameRow(centers)
      orderedHorizontally(0, 5)
    } else {
      sameRow(centers.slice(0, 2))
      sameRow(centers.slice(2))
      expect(centers[2]).toBeGreaterThan(centers[0] + 20)
      orderedHorizontally(0, 1)
      orderedHorizontally(2, 5)
    }
    expect(boxes[0]!.width).toBeGreaterThanOrEqual(100)
    expect(boxes[5]!.x + boxes[5]!.width).toBeLessThanOrEqual(width)
    await expect(newOrder).toContainText('Новый заказ')
    await expectPageFrame(page, 0)
    await page.evaluate(() => window.scrollTo(0, 80))
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
    await expectToolbarAligned(true)
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(80)
    await expectToolbarAligned(true)
  }

  await page.locator('#orders').evaluate(element => { element.style.minHeight = '' })
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.setViewportSize({ width: 1280, height: 800 })
  await fullscreen.click()
  await expect(page.locator('#orders-page:fullscreen')).toBeVisible()
  await expect.poll(() => toolbar.evaluate(element =>
    Math.round(element.getBoundingClientRect().top),
  )).toBe(0)
  await pick('orders-period', 'all')
  await expect(page).toHaveURL(/period=all/)
  await status.click()
  await page.locator('[data-action-id="order-status-tab-preparing"]').click()
  await expect(page).toHaveURL(/status=preparing/)
  await expect(toolbar.locator('#orders-receiving')).toBeHidden()
  await filters.click()
  await expect(toolbar.locator('#orders-receiving-trigger')).toBeVisible()
  await pick('orders-receiving', 'delivery')
  await expect(page).toHaveURL(/receiving=delivery/)
  await expect(fullscreen).toHaveAttribute('aria-pressed', 'true')
  await fullscreen.click()
  await expect(page.locator('#orders-page:fullscreen')).toHaveCount(0)
  await expect(toolbar.locator('#orders-period')).toHaveValue('all')

  await page.setViewportSize({ width: 1024, height: 720 })
  await pick('orders-period', 'custom')
  const start = toolbar.locator('input[name="date_from"]')
  const end = toolbar.locator('input[name="date_to"]')
  await expect(start).toBeVisible()
  await expect(end).toBeVisible()
  await start.fill('2026-12-01')
  await expect(page).toHaveURL(/date_from=2026-12-01/)
  await end.fill('2026-12-03')
  await expect(page).toHaveURL(/date_to=2026-12-03/)
  await page.evaluate(() => {
    document.querySelector('#orders')!.setAttribute('style', 'min-height: 200vh')
    window.scrollTo(0, document.documentElement.scrollHeight)
  })
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
  await expect.poll(async () => {
    const toolbarBox = await toolbar.boundingBox()
    const upperEdge = await (await page.locator('#staff-context-navigation').isVisible()
      ? page.locator('#staff-context-navigation').boundingBox()
      : page.locator('#staff-header').boundingBox())
    return Math.round(toolbarBox!.y - (upperEdge!.y + upperEdge!.height))
  }).toBe(0)
})

test('the active status count has readable contrast in the dark theme', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await branchPage(page, 'orders')
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark' })

  await page.locator('#order-status-select').click()
  const count = page.locator('[data-action-id="order-status-tab-all"] .staff-badge')
  await expect(count).toBeVisible()
  await expect(count).toHaveText(/^\s*\d+\s*$/)
  const contrast = await count.evaluate(element => {
    const context = document.createElement('canvas').getContext('2d')!
    const luminance = (color: string) => {
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
      const [r, g, b] = Array.from(context.getImageData(0, 0, 1, 1).data)
        .slice(0, 3)
        .map((channel) => {
          const value = channel / 255
          return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
        })
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const { color, backgroundColor } = getComputedStyle(element)
    const fg = luminance(color)
    const bg = luminance(backgroundColor)
    return (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)
  })

  expect(contrast).toBeGreaterThanOrEqual(4.5)
})

test('dark page actions and dashboard shortcuts keep readable contrast', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await branchPage(page, 'dashboard')
  await page.locator('#staff-profile-trigger').click()
  await page.locator('#header-theme-dark').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

  const dashboardAction = page.locator('#dashboard-edit')
  const shortcut = page.locator('.dashboard-action-link').first()
  await expect(dashboardAction).toBeVisible()
  await expect(shortcut).toBeVisible()
  // Browsers serialize the theme tokens as either RGB or OKLCH.
  const colors = (element: Element) => {
    const style = getComputedStyle(element)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    const context = canvas.getContext('2d')!
    const channels = (color: string) => {
      context.clearRect(0, 0, 1, 1)
      context.fillStyle = color
      context.fillRect(0, 0, 1, 1)
      return Array.from(context.getImageData(0, 0, 1, 1).data).slice(0, 3)
    }
    return { background: channels(style.backgroundColor), text: channels(style.color) }
  }
  const contrast = (background: number[], text: number[]) => {
    const luminance = (channels: number[]) => channels.map(channel => {
      const value = channel / 255
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
    }).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)
    const values = [luminance(background), luminance(text)].sort((a, b) => b - a)
    return (values[0] + 0.05) / (values[1] + 0.05)
  }
  const expectReadableAction = async (control: typeof dashboardAction) => {
    await expect.poll(async () => {
      const actual = await control.evaluate(colors)
      return contrast(actual.background, actual.text)
    }).toBeGreaterThanOrEqual(4.5)
  }
  await expectReadableAction(dashboardAction)
  const dashboardColors = await dashboardAction.evaluate(colors)
  const shortcutColors = await shortcut.evaluate(colors)
  expect(contrast(shortcutColors.background, shortcutColors.text)).toBeGreaterThanOrEqual(4.5)
  expect(Math.max(...dashboardColors.background)).toBeLessThan(120)
  expect(Math.max(...shortcutColors.background)).toBeLessThan(120)

  await branchPage(page, 'products')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  const create = page.locator('#create-product')
  await expect(create).toBeVisible()
  await expectReadableAction(create)
  const createColors = await create.evaluate(colors)
  expect(Math.min(...createColors.background)).toBeGreaterThanOrEqual(50)
  expect(Math.max(...createColors.background)).toBeLessThan(120)
  expect(Math.min(...createColors.text)).toBeGreaterThan(180)
  expect(Math.min(...createColors.background)).toBeGreaterThan(Math.max(...shortcutColors.background))
  expect(createColors.background).not.toEqual(shortcutColors.background)
})

test('promotion action opens the scenario route', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await branchPage(page, 'promotions')
  await page.locator('main #staff-header-actions #new-promotion').click()
  await expect(page).toHaveURL(new RegExp(`/staff/b/${branchSlug}/promotions/new$`))
  await expect(page.locator('#promotion-scenarios')).toBeVisible()
})

test('standalone payment form Save is associated with its page action', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await branchPage(page, 'finance/payments')

  const toolbar = page.locator('main #payment-methods-toolbar.staff-page-toolbar')
  const save = toolbar.locator('.staff-page-toolbar-actions button[form="payments-form"]')
  await expect(save).toBeVisible()
  await expect(page.locator('#payments-form button[type="submit"]')).toHaveCount(0)
  await expectPageFrame(page, 'Способы оплаты')
  expect(await save.evaluate((button: HTMLButtonElement) => button.form?.id)).toBe('payments-form')
  await expect(save).toBeDisabled()
  const cash = page.locator('#payments-form input[name="payments[cash]"][type="checkbox"]')
  const card = page.locator('#payments-form input[name="payments[card_offline]"][type="checkbox"]')
  const changed = await card.isChecked() ? cash : card
  const initial = await changed.isChecked()
  let saveAttempted = false

  try {
    await changed.setChecked(!initial)
    await expect(save).toBeEnabled()
    saveAttempted = true
    await save.click()
    await expect(page.locator('#flash-group')).toContainText(/сохран|saved/i)
    await expect(save).toBeDisabled()
    await page.reload()
    await page.locator('[data-phx-main].phx-connected').waitFor()
    await expect(changed).toHaveJSProperty('checked', !initial)
  } finally {
    if (saveAttempted) {
      await page.reload()
      await page.locator('[data-phx-main].phx-connected').waitFor()

      if ((await changed.isChecked()) !== initial) {
        await changed.setChecked(initial)
        await expect(save).toBeEnabled()
        await save.click()
        await expect(save).toBeDisabled()
      }
    }
  }
})

test('sibling routes move from the expanded sidebar into header tabs when collapsed', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 1440, height: 900 })
  await branchPage(page, 'products')

  const tabs = page.locator('#staff-context-navigation .staff-header-route-tabs:not(.staff-header-inner-tabs)')
  const active = tabs.locator('[aria-current="page"]')
  await expect(tabs).toBeHidden()
  await expect(page.locator('#main-sidebar #sidebar-product-section-tab-products')).toBeVisible()
  await page.locator('#header-sidebar-toggle').click()
  await expect(tabs).toBeVisible()
  await expect(active).toHaveCount(1)
  await expect(active).toHaveCSS('height', '32px')
  await expect(active).toHaveCSS('font-size', '14px')
  await expect(active.locator('svg')).toHaveCSS('width', '16px')
  await expect(page.locator('#main-sidebar #sidebar-product-section-tab-products')).toBeHidden()
  await page.locator('#header-sidebar-toggle').click()
  await expect(tabs).toBeHidden()
})

test('double navigation keeps inner tabs and offers upper routes from the title', async ({ staff }) => {
  const page = await staff('e2e_admin')
  for (const { width, path, innerId } of [
    { width: 1440, path: `/staff/branches/${branchSlug}/edit`, innerId: 'branch-content-navigation' },
    { width: 390, path: `/staff/branches/${branchSlug}/edit`, innerId: 'branch-content-navigation' },
    { width: 390, path: '/staff/settings/data-transfer?branch=e2e', innerId: 'data-system-navigation' },
  ]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto(`${adminUrl}${path}`)
    await page.locator('[data-phx-main].phx-connected').waitFor()
    if (width === 1440) {
      await expect(page.locator('.staff-header-title-wrap .staff-header-title-picker')).toBeHidden()
      await page.locator('#header-sidebar-toggle').click()
    }
    const inner = page.locator(`#${innerId}`)
    const upper = page.locator('#staff-context-navigation .staff-header-route-tabs:not(.staff-header-inner-tabs)')
    const picker = page.locator('.staff-header-title-wrap .staff-header-title-picker')
    await expect(inner).toBeVisible()
    await expect(upper).toBeHidden()
    await expect(picker.locator('summary')).toBeVisible()
    await picker.locator('summary').click()
    await expect(picker.locator('.staff-header-title-menu')).toBeVisible()
    await expect(picker.locator('.staff-header-title-option[aria-current="page"]')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(picker.locator('.staff-header-title-menu')).toBeHidden()
    await expect(picker.locator('summary')).toBeFocused()
    await picker.locator('summary').click()
    const destination = picker.locator('.staff-header-title-option:not([aria-current])').first()
    const href = await destination.getAttribute('href')
    await destination.click()
    await expect(page).toHaveURL(`${adminUrl}${href}`)
  }
})

test('mobile sibling tabs stay available without inner navigation', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 390, height: 844 })
  await branchPage(page, 'products')
  const tabs = page.locator('#staff-context-navigation .staff-header-route-tabs:not(.staff-header-inner-tabs)')
  await expect(tabs).toBeVisible()
  await expect(tabs.locator('[aria-current="page"]')).toHaveCount(1)
  await expect(page.locator('#main-sidebar')).toBeHidden()
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )).toBeLessThanOrEqual(1)
})
