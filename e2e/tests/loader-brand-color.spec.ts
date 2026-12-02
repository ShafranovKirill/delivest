import { expect, test } from '@playwright/test'
import { adminUrl, branchSlug } from '../support/env'

const apiOrigin = adminUrl

test('reduced motion shows a static basket before the app starts', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/*.js', (route) => route.abort())
  await page.goto(`/${branchSlug}`)
  const basket = page.getByRole('status', { name: 'Загрузка' })
  await expect(basket.locator('#basket-front')).toBeVisible()
  const items = basket.locator('.db-item')
  await expect(items).toHaveCount(3)
  for (const item of await items.all()) await expect(item).toBeHidden()
  expect(await basket.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(0)
})

for (const cached of [false, true])
  for (const mode of ['light', 'dark'] as const) {
    test(`first visible basket uses SSI ${mode} color with ${cached ? 'stale cache' : 'cold cache'}`, async ({
      page,
      request,
    }) => {
      const seoResponse = await request.get(`${apiOrigin}/seo/head`)
      expect(seoResponse.ok()).toBeTruthy()
      const seoHead = await seoResponse.text()
      const color = seoHead.match(
        /<meta name="theme-color" content="(#[0-9a-fA-F]{6})">/,
      )?.[1]
      expect(color).toBeTruthy()
      const darkColor =
        seoHead.match(
          /<meta name="delivest-brand-color-dark" content="(#[0-9a-fA-F]{6})">/,
        )?.[1] ?? color

      await page.addInitScript(
        ({ hasCache, theme }) => {
          localStorage.setItem('delivest-theme', theme)
          if (hasCache) {
            localStorage.setItem(
              'franchise',
              JSON.stringify({
                franchise: {
                  primary_color: '#abcdef',
                  dark_primary_color: '#fedcba',
                },
              }),
            )
          } else {
            localStorage.removeItem('franchise')
          }
        },
        { hasCache: cached, theme: mode },
      )

      let release!: () => void
      const gate = new Promise<void>((resolve) => (release = resolve))
      await page.route('**/client/storefront/v1/bootstrap?*', async (route) => {
        await gate
        await route.continue()
      })
      await page.route('**/*', async (route) => {
        if (route.request().isNavigationRequest()) {
          const response = await route.fetch()
          const html = (await response.text()).replace(
            '<!--# include virtual="/__seo/head" -->',
            seoHead,
          )
          await route.fulfill({ response, body: html })
        } else {
          await route.fallback()
        }
      })

      await page.goto(`/${branchSlug}`, { waitUntil: 'domcontentloaded' })
      const basket = page.locator('.boot svg')
      await expect(basket).toBeVisible()
      const visibleColor = await basket.evaluate(
        (element) => getComputedStyle(element).color,
      )
      const hex = mode === 'dark' ? darkColor! : color!
      const rgb = `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`
      expect(visibleColor).toBe(rgb)
      release()
      await expect(basket).toHaveCount(0)
    })
  }

for (const { name, cache, mode, expectedColor } of [
  { name: 'cold light', cache: null, mode: 'light', expectedColor: '#462094' },
  { name: 'cold dark', cache: null, mode: 'dark', expectedColor: '#462094' },
  {
    name: 'cached light',
    cache: JSON.stringify({
      franchise: { primary_color: '#abcdef', dark_primary_color: '#fedcba' },
    }),
    mode: 'light',
    expectedColor: '#abcdef',
  },
  {
    name: 'cached dark',
    cache: JSON.stringify({
      franchise: { primary_color: '#abcdef', dark_primary_color: '#fedcba' },
    }),
    mode: 'dark',
    expectedColor: '#fedcba',
  },
  {
    name: 'unsafe cache',
    cache: JSON.stringify({
      franchise: { primary_color: '#abcdef; background: red' },
    }),
    mode: 'light',
    expectedColor: '#462094',
  },
  {
    name: 'malformed cache',
    cache: '{',
    mode: 'light',
    expectedColor: '#462094',
  },
]) {
  test(`without SSI, ${name} shows a colored basket before the API responds`, async ({
    page,
  }) => {
    await page.addInitScript(
      ({ stored, theme }) => {
        localStorage.setItem('delivest-theme', theme)
        if (stored === null) localStorage.removeItem('franchise')
        else localStorage.setItem('franchise', stored)
      },
      { stored: cache, theme: mode },
    )
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    await page.route('**/client/storefront/v1/bootstrap?*', async (route) => {
      await gate
      await route.continue()
    })
    await page.route('**/*', async (route) => {
      if (route.request().isNavigationRequest()) {
        const response = await route.fetch()
        const html = (await response.text()).replace(
          /<meta name="(?:theme-color|delivest-brand-color-dark|delivest-default-theme)"[^>]*>/g,
          '',
        )
        await route.fulfill({ response, body: html })
      } else {
        await route.fallback()
      }
    })

    await page.goto(`/${branchSlug}`, { waitUntil: 'domcontentloaded' })
    const basket = page.locator('.boot svg')
    await expect(basket).toBeVisible()
    await expect(basket.locator('#basket-front')).toBeVisible()
    const rgb = `rgb(${parseInt(expectedColor.slice(1, 3), 16)}, ${parseInt(expectedColor.slice(3, 5), 16)}, ${parseInt(expectedColor.slice(5, 7), 16)})`
    await expect(basket).toHaveCSS('color', rgb)
    await expect(page.locator('html')).not.toHaveClass(/boot-color-pending/)
    release()
    await expect(page.locator('.boot')).toHaveCount(0)
  })
}

test('switching branches keeps franchise colors and changing theme selects its dark color', async ({
  page,
}) => {
  const secondBranchId = '00000000-0000-4000-8000-000000000003'
  let secondBranch: Record<string, unknown> | undefined
  await page.route('**/client/storefront/v1/bootstrap?*', async (route) => {
    const requestedSecond = new URL(route.request().url()).searchParams.get('slug') === 'e2e-second'
    const url = requestedSecond ? route.request().url().replace('slug=e2e-second', `slug=${branchSlug}`) : undefined
    const response = await route.fetch(url ? { url } : undefined)
    const body = await response.json()
    secondBranch = {
      ...body.branches.find(
        (branch: { slug: string }) => branch.slug === branchSlug,
      ),
      id: secondBranchId,
      slug: 'e2e-second',
      name: 'E2E Second',
    }
    body.branches.push(secondBranch)
    if (requestedSecond) body.selected_branch = secondBranch
    await route.fulfill({ response, json: body })
  })

  await page.goto(`/${branchSlug}`)
  await expect(page.locator('.boot')).toHaveCount(0)
  const lightColor = await page
    .locator('html')
    .evaluate((html) => html.style.getPropertyValue('--boot-color-light'))
  const darkColor = await page
    .locator('html')
    .evaluate((html) => html.style.getPropertyValue('--boot-color-dark'))
  expect(lightColor).toMatch(/^#[0-9a-fA-F]{6}$/)
  expect(darkColor).toMatch(/^#[0-9a-fA-F]{6}$/)

  await page.getByRole('button', { name: 'E2E', exact: true }).first().click()
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /E2E Second/ })
    .click()
  await expect(page).toHaveURL(/\/e2e-second\/?$/)
  await expect(page.locator('html')).toHaveCSS('--boot-color-light', lightColor)
  await expect(page.locator('html')).toHaveCSS('--boot-color-dark', darkColor)

  await page.evaluate(() => localStorage.setItem('delivest-theme', 'dark'))
  await page.goto(`/${branchSlug}`)
  await expect(page.locator('html')).toHaveClass(/dark/)
  await expect(page.locator('html')).toHaveCSS('--boot-color-dark', darkColor)
  await page.unrouteAll({ behavior: 'wait' })
})
