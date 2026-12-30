import { expect, type Page } from '@playwright/test'
import { adminUrl, branchSlug } from '../support/env'
import { branchPage } from '../support/staff'
import { test } from '../support/test'

const shellIds = [
  'staff-header',
  'main-sidebar',
  'sidebar-home',
  'header-sidebar-toggle',
  'header-branch',
  'staff-profile-trigger',
  'staff-profile-menu',
  'command-palette',
]

async function expectNoHorizontalOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )).toBeLessThanOrEqual(1)
}

async function expectGlobalHeader(page: Page) {
  const header = page.locator('#staff-header')
  await expect(header.locator('#header-branch')).toBeVisible()
  await expect(header.locator('#command-palette-trigger')).toHaveCount(0)
  await expect(header.locator('#staff-header-separator')).toBeHidden()
  const toggle = header.locator('#header-sidebar-toggle')
  await expect.poll(() => toggle.evaluate(element => element.getBoundingClientRect().height)).toBe(36)
  await expect(toggle).toHaveCSS('border-top-width', '1px')
  await expect(toggle.locator('svg')).toHaveCSS('width', '22px')
  await expect(toggle.locator('svg')).toHaveCSS('height', '22px')
  const branchSummary = header.locator('#header-branch summary')
  const mobile = page.viewportSize()!.width < 720
  await expect.poll(() => branchSummary.evaluate(element => element.getBoundingClientRect().height)).toBe(mobile ? 44 : 40)
  await expect(branchSummary).toHaveCSS('border-top-width', mobile ? '1px' : '0px')
  await expect(header.locator('h1#staff-header-page-title')).toBeVisible()
  await expect(header.locator('h1#staff-header-page-title')).toHaveCSS('font-size', '18px')
  await expect(header.locator('h1#staff-header-page-title')).toHaveCSS('font-weight', '500')
  await expect(page.locator('main h1:visible')).toHaveCount(0)
  await expect.poll(() => header.evaluate((element) =>
    Math.round(element.getBoundingClientRect().height),
  )).toBeGreaterThanOrEqual(48)
}

test('desktop shell separates global controls, page title and sidebar footer', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 1440, height: 900 })
  await branchPage(page, 'dashboard')

  await expectGlobalHeader(page)
  for (const id of shellIds) {
    expect(await page.locator(`#${id}`).count(), `${id} should be unique`).toBe(1)
  }
  await expect(page.locator('#staff-header h1:visible')).toHaveCount(1)
  await expect(page.locator('#staff-header h1:visible')).not.toBeEmpty()
  await expect(page.locator('#main-sidebar #sidebar-home')).toHaveAttribute('href', /\/staff$/)
  await expect(page.locator('#main-sidebar #sidebar-home')).toBeHidden()
  const branchDetails = page.locator('#staff-header #header-branch')
  const branchSummary = branchDetails.locator('summary')
  const sidebarBox = (await page.locator('#main-sidebar').boundingBox())!
  const branchBox = (await branchSummary.boundingBox())!
  expect(sidebarBox.x).toBe(8)
  expect(sidebarBox.width).toBe(240)
  expect((await page.locator('#staff-header').boundingBox())!.x).toBe(256)
  await expect(page.locator('.staff-shell-content')).toHaveCSS('margin-left', '256px')
  expect(branchBox.x - sidebarBox.x).toBe(8)
  expect(branchBox.y - sidebarBox.y).toBe(8)
  expect(sidebarBox.x + sidebarBox.width - branchBox.x - branchBox.width).toBe(8)
  await expect(branchSummary).not.toHaveCSS('box-shadow', 'none')
  await expect(branchSummary.locator('img.staff-branch-mark')).toHaveAttribute('src', /\/images\/admin\/logo-gray(?:-[a-f0-9]+)?\.svg(?:\?.*)?$/)
  await expect(branchSummary.locator('img.staff-branch-mark')).toHaveCSS('width', '27px')
  await expect(branchSummary.locator('img.staff-branch-mark')).toHaveCSS('height', '27px')
  await expect(branchSummary.locator('.staff-branch-label')).toHaveCSS('text-align', 'left')
  await expect(branchSummary.locator('.staff-branch-label')).toHaveCSS('font-weight', '500')
  await expect.poll(async () => {
    const mark = (await branchSummary.locator('.staff-branch-mark').boundingBox())!
    const label = (await branchSummary.locator('.staff-branch-label').boundingBox())!
    return label.x - mark.x - mark.width
  }).toBe(8)
  await expect.poll(async () => {
    const mark = (await branchSummary.locator('.staff-branch-mark').boundingBox())!
    const label = (await branchSummary.locator('.staff-branch-label').boundingBox())!
    return label.height - mark.height
  }).toBe(3)
  await branchSummary.click()
  const branchMenu = page.locator('#header-branch-menu')
  const branchOptions = branchMenu.locator('a[data-branch-option]')
  await expect.poll(() => branchOptions.count()).toBeGreaterThan(1)
  expect(await branchMenu.locator('a').count()).toBe(await branchOptions.count())
  await expect(branchMenu.locator('#header-branch-picker, #branch-picker-home, input')).toHaveCount(0)
  await branchOptions.filter({ hasText: 'E2E Board' }).click()
  await expect(page).toHaveURL(/\/staff\/b\/e2e-board\/dashboard$/)
  await expect(branchSummary.locator('.staff-branch-name')).toHaveText('E2E Board')
  await page.goto(`${adminUrl}/staff/branches/select`)
  await expect(page).toHaveURL(`${adminUrl}/staff/branches/select`)
  await page.locator('#branch-select-table tbody').getByRole('row').filter({
    has: page.getByText('E2E', { exact: true }),
  }).getByRole('link', { name: 'Перейти' }).click()
  await expect(page).toHaveURL(/\/staff\/b\/e2e\/dashboard$/)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await expect(page.locator('#main-sidebar #nav-section-settings')).toBeVisible()
  await expect(page.locator('#main-sidebar .staff-sidebar-footer #staff-profile')).toBeVisible()
  await expect(page.locator('#main-sidebar #command-palette-trigger')).toHaveCount(0)

  await expect(branchSummary.locator('.staff-franchise-name')).toBeVisible()
  await expect(branchSummary.locator('.staff-franchise-name')).not.toBeEmpty()
  await expect(branchSummary.locator('.staff-branch-name')).toHaveText('E2E')
  await expect.poll(async () => {
    const franchise = (await branchSummary.locator('.staff-franchise-name').boundingBox())!
    const branch = (await branchSummary.locator('.staff-branch-name').boundingBox())!
    return branch.y - franchise.y
  }).toBeGreaterThan(0)
  await expect(branchSummary.locator('img.staff-branch-mark')).toBeVisible()
  await expect(branchSummary.locator('svg')).toHaveCount(1)
  await expect.poll(() => branchSummary.locator('.staff-branch-label').evaluate(
    label => label.scrollWidth - label.clientWidth,
  )).toBeLessThanOrEqual(1)
  await branchSummary.focus()
  await branchSummary.press('Space')
  await expect(branchDetails).toHaveAttribute('open', '')
  await branchSummary.press('Escape')
  await expect(branchDetails).not.toHaveAttribute('open', '')
  await expect(branchSummary).toBeFocused()
  await branchSummary.click()
  await expect(branchDetails).toHaveAttribute('open', '')
  await page.locator('#staff-header').click()
  await expect(branchDetails).not.toHaveAttribute('open', '')
  await branchSummary.click()
  const selected = page.locator('#header-branch-menu a.staff-menu-active')
  await expect(selected).toHaveCount(1)
  const selectedLabel = await selected.innerText()
  await selected.click()
  await expect(page).toHaveURL(/\/staff\/b\/e2e\/dashboard$/)
  await expect(page.locator('#header-branch')).toContainText(selectedLabel)
})

test('profile, theme, search, and sidebar collapse work together', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 1440, height: 900 })
  await branchPage(page, 'dashboard')

  const trigger = page.locator('#main-sidebar #staff-profile-trigger')
  const menu = page.locator('#staff-profile-menu')
  await expect(trigger).not.toHaveCSS('box-shadow', 'none')
  await trigger.click()
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(menu).toBeVisible()
  await expect(menu.locator('.staff-menu-languages [aria-current="true"]')).toHaveText('Русский')
  await expect(menu.locator('a[href="/locale/en"]')).toBeVisible()
  await expect(menu.locator('.staff-menu-languages a')).toHaveCount(1)
  await expect(menu.locator('.staff-menu-themes [role="menuitemradio"]')).toHaveCount(3)
  await expect(menu.locator('#orders-sound-toggle')).toBeVisible()
  await expect(menu.locator('#header-push-toggle')).toHaveCount(1)
  await expect(menu.locator('a[href="/staff/auth/log_out"]')).toBeVisible()
  await expect(menu).toHaveAttribute('data-slot', 'dropdown-menu-content')
  await page.keyboard.press('End')
  await expect(menu.locator('a[href="/staff/auth/log_out"]')).toBeFocused()
  await page.keyboard.press('Home')
  await expect(menu.locator('a[href="/locale/en"]')).toBeFocused()

  await menu.locator('#header-theme-system').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme-source', 'system')
  await expect(menu.locator('#header-theme-system')).toHaveAttribute('aria-checked', 'true')
  await expect(menu.locator('.staff-menu-themes [aria-checked="true"]')).toHaveCount(1)
  expect(await page.evaluate(() => [localStorage.getItem('phx:theme'), localStorage.getItem('theme')])).toEqual([null, null])
  const originalTheme = await page.locator('html').getAttribute('data-theme')
  const changeTheme = originalTheme === 'dark' ? '#header-theme-light' : '#header-theme-dark'
  await menu.locator(changeTheme).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', originalTheme === 'dark' ? 'light' : 'dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme-source', 'user')
  await expect(menu.locator(changeTheme)).toHaveAttribute('aria-checked', 'true')
  await trigger.click()
  await expect(menu).toBeHidden()
  await trigger.click()
  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()
  await trigger.click()
  await page.locator('#staff-header h1').click()
  await expect(menu).toBeHidden()

  const palette = page.locator('dialog#command-palette')
  await page.keyboard.press('ControlOrMeta+k')
  await expect(palette).toBeVisible()
  await expect(page.locator('#command-palette').getByRole('combobox')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(palette).toBeHidden()
  await page.keyboard.press('ControlOrMeta+k')
  await expect(palette).toBeVisible()
  await page.keyboard.press('Escape')

  const sidebarToggle = page.locator('#header-sidebar-toggle')
  await sidebarToggle.click()
  await expect(page.locator('html')).toHaveAttribute('data-sidebar-collapsed', '')
  await expect(trigger).toHaveCSS('box-shadow', 'none')
  const sidebar = page.locator('#main-sidebar')
  await expect(sidebar.locator('#sidebar-home img')).toHaveAttribute('src', /\/images\/admin\/logo-gray(?:-[a-f0-9]+)?\.svg(?:\?.*)?$/)
  const group = sidebar.locator('#sidebar-group-menu-toggle')
  const disclosure = group.locator('.staff-sidebar-disclosure')
  const submenu = sidebar.locator('#sidebar-product-section-tab-products')
  await expect(sidebar).toBeVisible()
  await expect(sidebar.locator('#sidebar-home')).toBeVisible()
  await expect(page.locator('#header-branch summary')).toHaveCSS('border-top-width', '1px')
  await expect(group.locator('.staff-sidebar-menu-icon')).toBeVisible()
  await expect(group.locator('span')).toBeHidden()
  await expect(submenu).toBeHidden()
  await expect(sidebarToggle).toBeFocused()
  await expect(sidebarToggle).toHaveAttribute('aria-expanded', 'false')
  await expect.poll(async () => (await sidebar.boundingBox())?.x).toBe(0)
  await expect.poll(async () => (await sidebar.boundingBox())?.width).toBeCloseTo(57.6, 1)
  await expect.poll(async () => (await page.locator('#staff-header').boundingBox())?.x).toBeCloseTo(57.6, 1)
  await expect.poll(() => page.locator('.staff-shell-content').evaluate(element =>
    parseFloat(getComputedStyle(element).marginLeft))).toBeCloseTo(57.6, 1)
  await page.screenshot({ path: test.info().outputPath('sidebar-icons-desktop.png') })
  await page.reload()
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await expect(page.locator('html')).toHaveAttribute('data-sidebar-collapsed', '')
  await expect(sidebar).toBeVisible()
  await group.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('html')).not.toHaveAttribute('data-sidebar-collapsed', '')
  await expect(submenu).toBeVisible()
  await expect(disclosure).toHaveAttribute('data-lucide', 'chevron-down')
  await expect(disclosure).toHaveCSS('transform', 'matrix(-1, 0, 0, -1, 0, 0)')
  await group.click()
  await expect(submenu).toBeHidden()
  await expect(disclosure).toHaveCSS('transform', 'none')
  await group.click()
  await expect(submenu).toBeVisible()
  await expect(submenu.locator('svg')).toHaveCount(0)
  await expectGlobalHeader(page)
  await page.locator('#staff-profile-trigger').click()
  await expect(menu).toBeVisible()
  const menuBox = await menu.boundingBox()
  expect(menuBox).not.toBeNull()
  expect(menuBox!.x).toBeGreaterThanOrEqual(0)
  expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(1440)
  expect(menuBox!.y).toBeGreaterThanOrEqual(0)
  expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(900)
  await page.keyboard.press('Escape')
  await page.keyboard.press('ControlOrMeta+k')
  await expect(palette).toBeVisible()
  await page.keyboard.press('Escape')
})

test('floating desktop sidebar stays pinned in a half-width window', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.setViewportSize({ width: 720, height: 844 })
  await branchPage(page, 'dashboard')

  const sidebar = page.locator('#main-sidebar')
  const toggle = page.locator('#staff-header #header-sidebar-toggle')
  await expect(sidebar).toBeVisible()
  await expect(page.locator('#staff-sidebar-overlay')).toBeHidden()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('#command-palette-trigger')).toHaveCount(0)
  const bounds = await sidebar.boundingBox()
  expect(bounds!.x).toBeGreaterThan(0)
  expect(bounds!.y).toBeGreaterThan(0)
  expect(bounds!.y + bounds!.height).toBeLessThan(844)
  await expectNoHorizontalOverflow(page)

  await toggle.click()
  await expect(sidebar).toBeVisible()
  await expect.poll(async () => (await sidebar.boundingBox())?.width).toBeCloseTo(57.6, 1)
  const rail = (await sidebar.boundingBox())!
  expect(rail.x).toBe(0)
  expect(rail.x + rail.width / 2).toBeCloseTo(57.6 / 2, 1)
  expect((await page.locator('#staff-header').boundingBox())!.x).toBeCloseTo(57.6, 1)
  await expect.poll(() => page.locator('.staff-shell-content').evaluate(element =>
    parseFloat(getComputedStyle(element).marginLeft))).toBeCloseTo(57.6, 1)
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expectNoHorizontalOverflow(page)
  await toggle.click()
  await expect(sidebar).toBeVisible()
  await expect(page.locator('#staff-sidebar-overlay')).toBeHidden()
  await expect(toggle).toBeFocused()
})

test('mobile sidebar opens from header and closes after navigation', async ({ staff }) => {
  const page = await staff('e2e_admin')

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await branchPage(page, 'dashboard')
    const sidebar = page.locator('#main-sidebar')
    const openToggle = page.locator('#header-sidebar-toggle')
    await expect(sidebar).toBeHidden()
    await expect(openToggle).toBeVisible()
    await expect(openToggle).toHaveAttribute('aria-expanded', 'false')
    await expectGlobalHeader(page)
    await expect.poll(async () => (await page.locator('#staff-header').boundingBox())?.x).toBe(0)
    await expect.poll(() => page.locator('.staff-shell-content').evaluate((el) => getComputedStyle(el).marginLeft)).toBe('0px')
    await expectNoHorizontalOverflow(page)
    if (width === 390) await page.screenshot({ path: test.info().outputPath('sidebar-hidden-mobile.png') })

    const branchSummary = page.locator('#header-branch summary')
    const branchMenu = page.locator('#header-branch-menu')
    await branchSummary.focus()
    await branchSummary.press('Space')
    await expect(branchMenu).toBeVisible()
    const branchMenuBox = await branchMenu.boundingBox()
    expect(branchMenuBox).not.toBeNull()
    expect(branchMenuBox!.x).toBeGreaterThanOrEqual(0)
    expect(branchMenuBox!.x + branchMenuBox!.width).toBeLessThanOrEqual(width)
    await page.keyboard.press('Escape')
    await expect(branchMenu).toBeHidden()
    await expect(branchSummary).toBeFocused()

    await openToggle.click()
    await expect(page.locator('html')).toHaveAttribute('data-sidebar-open', '')
    await expect(sidebar).toBeVisible()
    await expect(page.locator('#sidebar-home')).toBeFocused()
    await expect(page.locator('#sidebar-home')).toBeVisible()
    await expect(page.locator('#nav-section-settings')).toBeVisible()
    const menuGroup = page.locator('#sidebar-group-menu-toggle')
    await expect(menuGroup).toHaveCSS('list-style-type', 'none')
    await expect(menuGroup.locator('svg[data-lucide]')).toHaveCount(2)
    await expect(page.locator('#staff-sidebar-overlay')).toBeVisible()
    await expectNoHorizontalOverflow(page)

    await page.locator('#staff-profile-trigger').click()
    const mobileMenu = page.locator('#staff-profile-menu')
    await expect(mobileMenu).toBeVisible()
    await expect(page.locator('#staff-profile-trigger')).not.toHaveCSS('box-shadow', 'none')
    const menuBox = await mobileMenu.boundingBox()
    expect(menuBox).not.toBeNull()
    expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(width)
    await page.keyboard.press('Escape')
    await expect(mobileMenu).toBeHidden()
    await expect(sidebar).toBeVisible()
    await expect(page.locator('#staff-header h1:visible')).toHaveCount(1)

    if (await page.locator('#sidebar-group-analytics').getAttribute('open') === null) {
      await page.locator('#sidebar-group-analytics-toggle').click()
    }
    const statistics = page.locator('#main-sidebar #sidebar-section-nav-statistics')
    await expect(statistics).toHaveAttribute('href', /\/staff\/branches\/select\?/)
    await statistics.click()
    await expect(page.locator('main #branch-select-page')).toBeVisible()
    await expect(page.locator('html')).not.toHaveAttribute('data-sidebar-open', '')
    await expect(sidebar).toBeHidden()
    await expect(openToggle).toBeVisible()
    await expect(openToggle).toBeFocused()
    const branchRow = page.locator('#branch-select-table tbody tr').filter({
      has: page.getByText('E2E', { exact: true }),
    })
    await branchRow.getByRole('link', { name: 'Перейти' }).click()
    await expect(page).toHaveURL(`${adminUrl}/staff/b/${branchSlug}/statistics`)
    await expect(page.locator('html')).not.toHaveAttribute('data-sidebar-open', '')
    await expectNoHorizontalOverflow(page)

    await page.goto(`${adminUrl}/staff/branches`)
    await page.locator('[data-phx-main].phx-connected').waitFor()
    const createAction = page.locator('main #branches-toolbar .staff-page-toolbar-actions #create-branch')
    await expect(createAction).toBeVisible()
    const actionBox = await createAction.boundingBox()
    expect(actionBox).not.toBeNull()
    expect(actionBox!.x).toBeGreaterThanOrEqual(0)
    expect(actionBox!.x + actionBox!.width).toBeLessThanOrEqual(width)
    await expectNoHorizontalOverflow(page)
  }
})

test('branch selection page has the only visible title', async ({ staff }) => {
  const page = await staff('e2e_admin')
  await page.goto(`${adminUrl}/staff/branches/select`)
  await page.locator('[data-phx-main].phx-connected').waitFor()
  await expect(page.locator('#staff-header h1:visible')).toHaveText('Выберите филиал')
  await expect(page.locator('main h1:visible')).toHaveCount(0)
  await expect(page.locator('h1:visible')).toHaveCount(1)
  await expectGlobalHeader(page)
})
