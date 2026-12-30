import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { expect, test, type Locator, type Page } from "@playwright/test"

/** The closet's own line of news. The stylist and settings have theirs. */
const newsOf = (page: Page) => page.locator("header").getByRole("status")

const PASSWORD = "correct-horse-battery"
const photo = (name: string) => ({
  name,
  mimeType: "",
  buffer: readFileSync(`tests/fixtures/${name}`),
})
const shot = (page: Page, name: string) =>
  page.screenshot({
    animations: "disabled",
    path: `test-results/shots/${test.info().project.name}-${name}.png`,
  })

function createAccount(name: string, ...options: string[]) {
  execFileSync("node", ["scripts/user.ts", name, ...options], {
    input: `${PASSWORD}\n`,
    env: { ...process.env, DATA_DIR: test.info().project.metadata.dataDir },
  })
}

async function signIn(page: Page, name: string, password = PASSWORD) {
  await page.goto("/")
  await expect(page).toHaveURL(/\/login$/)
  await page.getByLabel("Name").fill(name)
  await page.getByLabel("Password").fill(password)
  await page.getByRole("button", { name: "Open the closet" }).click()
}

/** Follows a link in the header, which phones keep in a menu. */
async function go(page: Page, name: string) {
  if (test.info().project.name === "phone") {
    await page.getByRole("button", { name: "Menu" }).click()
    await page.getByRole("menuitem", { name }).click()
  } else {
    await page
      .locator("header")
      .getByRole(name === "Sign out" ? "button" : "link", { name })
      .click()
  }
}

/** Unfolds the optional fields, which only phones fold away. */
async function openOptions(page: Page) {
  if (test.info().project.name !== "phone") return
  await expect(page.getByLabel("Always keep in mind")).toBeHidden()
  await page.getByRole("button", { name: "Options" }).click()
}

test("adds, edits, filters and removes clothes", async ({ page, browser }) => {
  const problems: string[] = []
  page.on("pageerror", (e) => problems.push(e.message))
  const user = `main-${test.info().project.name}`
  createAccount(user)

  await signIn(page, user, "wrong-password")
  await expect(page.getByText("don't match")).toBeVisible()
  await shot(page, "login")
  await signIn(page, user)

  // The empty closet shows labeled samples.
  await expect(newsOf(page)).toContainText("sample clothes")
  await page.getByRole("button", { name: "Emerald satin slip dress" }).click()
  await expect(page.getByRole("dialog")).toContainText("satin, midi")
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toBeHidden()
  // Every hanger sits on the rail, however long the name below it is.
  const hangers = await page
    .getByRole("group", { name: "Clothes in the closet" })
    .locator("button > svg:first-child")
    .evaluateAll((all) => all.map((svg) => svg.getBoundingClientRect().top))
  expect(new Set(hangers).size).toBe(1)
  await shot(page, "sample")

  // One bad file does not stop the good ones.
  await page
    .getByLabel("Add photos of clothes")
    .setInputFiles([
      photo("sideways.jpg"),
      { name: "fake.jpg", mimeType: "image/jpeg", buffer: Buffer.from("no") },
      photo("sideways.heic"),
    ])
  await expect(newsOf(page)).toContainText("Could not add fake.jpg")
  const pieces = page
    .getByRole("group", { name: "Clothes in the closet" })
    .getByRole("button")
  await expect(pieces).toHaveCount(2)
  await expect
    .poll(() =>
      pieces
        .locator("img")
        .evaluateAll((all) =>
          all.every((i) => (i as HTMLImageElement).naturalWidth > 0)
        )
    )
    .toBe(true)

  await pieces.first().click()
  await expect(page.getByRole("dialog")).toBeVisible()
  await shot(page, "edit")
  await page.getByLabel("Name").fill("Red wool coat with a very long name")
  await expect(page.getByLabel("How warm")).toBeHidden()
  await page.getByLabel("Type").selectOption("Jackets")
  await page.getByLabel("How warm").selectOption("warm")
  await shot(page, "edit-warmth")
  await page.getByLabel("How dressy").selectOption("smart")
  await page.getByLabel("Details").fill("wool, knee length")
  await page.getByRole("switch", { name: "Available to wear" }).click()
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(page.getByRole("dialog")).toBeHidden()

  await page.reload()
  const coat = pieces.filter({ hasText: "Red wool coat" })
  await expect(coat).toContainText("long name - Warm")
  await expect(coat).toContainText("Not available")
  await shot(page, "closet")

  await page.getByRole("button", { name: "Jackets", exact: true }).click()
  await expect(pieces).toHaveCount(1)
  const src = await coat.locator("img").getAttribute("src")
  await coat.click()
  await expect(page.getByLabel("How warm")).toHaveValue("warm")
  await expect(page.getByLabel("Details")).toHaveValue("wool, knee length")
  await expect(page.getByLabel("How dressy")).toHaveValue("smart")

  // Photos need the login of the person who owns them.
  expect((await page.request.get(src!)).status()).toBe(200)
  const stranger = await browser.newContext()
  expect(
    (await stranger.request.get(new URL(src!, page.url()).href)).status()
  ).toBe(404)
  const upload = { data: "x", headers: { origin: new URL(page.url()).origin } }
  const url = new URL("/api/pieces", page.url()).href
  expect((await stranger.request.post(url, upload)).status()).toBe(401)
  expect(
    (
      await page.request.post(url, {
        data: "x",
        headers: { origin: "https://evil.example" },
      })
    ).status()
  ).toBe(403)
  await stranger.close()

  await page.getByRole("button", { name: "Remove from closet" }).click()
  await expect(page.getByRole("alertdialog")).toBeVisible()
  await shot(page, "confirm")
  await page.getByRole("button", { name: "Remove it" }).click()
  await expect(page.getByRole("dialog")).toBeHidden()
  await expect(pieces).toHaveCount(1)
  expect((await page.request.get(src!)).status()).toBe(404)

  await go(page, "Sign out")
  await expect(page).toHaveURL(/\/login$/)
  expect(problems).toEqual([])
})

test("dark version and no sideways scrolling", async ({ page }) => {
  const user = `dark-${test.info().project.name}`
  createAccount(user)
  await page.emulateMedia({ colorScheme: "dark" })
  await signIn(page, user)
  await expect(newsOf(page)).toContainText("sample clothes")
  await shot(page, "dark")
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
})

test("describes photos, and offers a retry when it can't", async ({ page }) => {
  const user = `ai-${test.info().project.name}`
  createAccount(user, "--admin")
  await signIn(page, user)
  const status = newsOf(page)
  const pieces = page
    .getByRole("group", { name: "Clothes in the closet" })
    .getByRole("button")

  // Without a key the photos are still saved.
  await go(page, "Settings")
  await page.getByLabel("AI provider").selectOption("anthropic")
  await page.getByRole("button", { name: "Save and check" }).click()
  await expect(page.getByText("The AI isn't set up yet")).toBeVisible()
  await shot(page, "settings")
  await page.getByRole("link", { name: "Back to the closet" }).click()
  await page
    .getByLabel("Add photos of clothes")
    .setInputFiles([photo("sideways.jpg"), photo("sideways.heic")])
  await expect(status).toContainText("2 photos are saved but not described")
  await expect(pieces).toHaveCount(2)
  await expect(pieces.first()).toContainText("No description")
  await shot(page, "undescribed")

  await go(page, "Settings")
  await page.getByLabel("AI provider").selectOption("fake")
  await page.getByRole("button", { name: "Save and check" }).click()
  await expect(page.getByText("Saved and connected")).toBeVisible()
  await page.getByRole("link", { name: "Back to the closet" }).click()
  await page.getByRole("button", { name: "Try again" }).click()
  await expect(status).toContainText("2 pieces in your closet")
  await expect(pieces.first()).toContainText("Pretend blue shirt")

  // A hand-written description can be replaced on request.
  await pieces.first().click()
  await page.getByLabel("Name").fill("Mine")
  await page.getByRole("button", { name: "Save changes" }).click()
  await pieces.filter({ hasText: "Mine" }).click()
  await shot(page, "edit-ai")
  await page.getByRole("button", { name: "Describe it for me" }).click()
  await expect(pieces.filter({ hasText: "Pretend" })).toHaveCount(2)
})

test("signs in with a ChatGPT plan and describes a photo with it", async ({
  page,
}) => {
  const user = `codex-${test.info().project.name}`
  createAccount(user, "--admin")
  await signIn(page, user)
  await go(page, "Settings")
  await page.getByLabel("AI provider").selectOption("codex")
  await shot(page, "codex-start")
  await page.getByRole("button", { name: "Sign in with ChatGPT" }).click()
  await expect(page.getByText("WEAR-12345")).toBeVisible()
  await expect(
    page.getByRole("link", { name: "Open the sign-in page" })
  ).toHaveAttribute("href", "https://auth.openai.com/codex/device")
  await shot(page, "codex-code")

  await expect(page.getByText("now uses your ChatGPT plan")).toBeVisible()
  await expect(page.getByLabel("Model for describing photos")).toHaveValue(
    "gpt-9"
  )
  await expect(
    page.getByRole("button", { name: "Sign in again" })
  ).toBeVisible()
  await shot(page, "codex-done")

  await page.getByRole("link", { name: "Back to the closet" }).click()
  await page
    .getByLabel("Add photos of clothes")
    .setInputFiles([photo("sideways.jpg")])
  await expect(
    page.getByRole("group", { name: "Clothes in the closet" })
  ).toContainText("Codex red shirt")

  // Signing out forgets the tokens, and says so instead of using another AI.
  await go(page, "Settings")
  await page.getByRole("switch", { name: "Sign out of ChatGPT" }).click()
  await page.getByRole("button", { name: "Save and check" }).click()
  await expect(page.getByText("The AI isn't set up yet")).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Sign in with ChatGPT" })
  ).toBeVisible()
})

test("cleans up new photos and keeps the real ones", async ({ page }) => {
  const user = `clean-${test.info().project.name}`
  createAccount(user, "--admin")
  await signIn(page, user)
  await go(page, "Settings")
  await page.getByLabel("AI provider").selectOption("fake")
  await page.getByLabel("Clean up new photos").selectOption("openai")
  await page.getByRole("button", { name: "Save and check" }).click()
  await expect(page.getByText("photo clean-up won't work yet")).toBeVisible()
  await shot(page, "clean-settings")

  // The photo is saved even though cleaning it up can't work.
  await page.getByRole("link", { name: "Back to the closet" }).click()
  await page
    .getByLabel("Add photos of clothes")
    .setInputFiles([photo("sideways.jpg")])
  const status = newsOf(page)
  await expect(status).toContainText("1 photo wasn't cleaned up")
  await shot(page, "clean-failed")
  await page.getByRole("button", { name: "Leave as is" }).click()
  await expect(status).toContainText("1 piece in your closet")

  await go(page, "Settings")
  await page.getByLabel("Clean up new photos").selectOption("fake")
  await page.getByRole("button", { name: "Save and check" }).click()
  await expect(page.getByText("Saved and connected")).toBeVisible()
  await page.getByRole("link", { name: "Back to the closet" }).click()

  const piece = page
    .getByRole("group", { name: "Clothes in the closet" })
    .getByRole("button")
  await piece.click()
  const dialog = page.getByRole("dialog")
  const picture = dialog.getByRole("img")
  await expect(picture).not.toHaveAttribute("src", /clean=/)
  await dialog.getByRole("button", { name: "Clean up this photo" }).click()
  await expect(picture).toHaveAttribute("src", /clean=/, { timeout: 10_000 })
  await expect
    .poll(() => picture.evaluate((i: HTMLImageElement) => i.naturalWidth))
    .toBeGreaterThan(0)
  await shot(page, "clean-dialog")

  const cleanSrc = (await picture.getAttribute("src"))!
  expect((await page.request.get(cleanSrc)).headers()["content-type"]).toBe(
    "image/webp"
  )
  expect((await page.request.get(`${cleanSrc}x`)).status()).toBe(404)

  await dialog.getByRole("button", { name: "Real photo" }).click()
  await expect(picture).not.toHaveAttribute("src", /clean=/)
  await dialog.getByRole("button", { name: "Cleaned up" }).click()
  await expect(picture).toHaveAttribute("src", /clean=/)
  await dialog.getByRole("button", { name: "Close", exact: true }).click()
  await shot(page, "clean-rail")

  // Leaves clean-up off for the tests that follow.
  await go(page, "Settings")
  await page.getByLabel("Clean up new photos").selectOption("off")
  await page.getByRole("button", { name: "Save and check" }).click()
  await expect(page.getByText("Saved and connected")).toBeVisible()
})

test("asks about their style once, and lets them change it", async ({
  page,
}) => {
  const user = `style-${test.info().project.name}`
  createAccount(user)
  await signIn(page, user)
  const offer = page.getByRole("heading", { name: "Help your stylist" })
  await expect(offer).toBeVisible()
  await offer.scrollIntoViewIfNeeded()
  await shot(page, "style-offer")
  await page.getByRole("link", { name: "Answer the questions" }).click()

  await expect(page).toHaveURL(/\/style$/)
  const question = page.getByRole("heading", { level: 2 })
  const tap = (name: string) => page.getByRole("button", { name }).click()
  const answer = (name: string) =>
    page.getByRole("button", { name, exact: true }).click()
  await expect(question).toHaveText("Whose clothes do you mostly wear?")
  await answer("Women's")
  await expect(question).toContainText("put on a sweater")
  await expect(question).toBeFocused()
  await expect(page.getByText("Question 2 of 11")).toBeVisible()
  await shot(page, "style-question")
  await answer("22 °C")
  await expect(question).toContainText("put on a jacket")
  await tap("Skip")
  await expect(question).toContainText("both, a sweater and a jacket")
  // Back shows the answer, and Next keeps it.
  await tap("Back")
  await tap("Back")
  await expect(
    page.getByRole("button", { name: "22 °C", exact: true })
  ).toHaveAttribute("aria-pressed", "true")
  await tap("Next")
  await tap("Skip")
  await answer("16 °C")
  await expect(question).toContainText("a light jacket, on its own")
  await tap("Skip")
  await tap("Skip")
  await expect(question).toContainText("How do you like to dress?")
  for (const style of ["Relaxed", "Classic", "Edgy"]) await answer(style)
  await expect(page.getByRole("button", { name: "Minimal" })).toBeDisabled()
  await shot(page, "style-taste")
  await tap("Next")
  await answer("Low or block heels only")
  await expect(question).toHaveText("How often would you wear a dress?")
  await answer("Mostly for events")
  await expect(question).toHaveText("How often would you wear a skirt?")
  await shot(page, "style-skirts")
  await answer("Hardly ever")
  await expect(question).toContainText("legs covered")
  await tap("Skip")

  // At the end, and on later visits, every answer can be changed.
  const jacket = page.getByRole("button", { name: "put on a jacket" })
  await expect(jacket).toContainText("Not answered")
  await shot(page, "style-list")
  await page.reload()
  await jacket.click()
  await answer("19 °C")
  await expect(jacket).toContainText("19 °C")
  // Leaving a question with Back changes nothing.
  const taste = page.getByRole("button", { name: "like to dress" })
  await taste.click()
  await answer("Edgy")
  await tap("Back")
  await expect(taste).toContainText("Relaxed, Classic, Edgy")
  await page.getByRole("button", { name: "about heels" }).click()
  await tap("Clear my answer")
  await expect(page.getByRole("button", { name: "about heels" })).toContainText(
    "Not answered"
  )
  await tap("Done")

  await openOptions(page)
  await expect(page.getByText("Sweater below: 22 °C")).toContainText(
    "Jacket below: 19 °C · Sweater and jacket below: 16 °C · Style: Relaxed, Classic, Edgy · Dresses: Mostly for events · Skirts: Hardly ever"
  )
  await expect(offer).toBeHidden()
  await page.getByText("Sweater below: 22 °C").scrollIntoViewIfNeeded()
  await shot(page, "style-summary")
  await page.getByRole("link", { name: "Change your answers" }).click()
  await expect(jacket).toBeVisible()
})

test("takes style answers in their own words", async ({ page }) => {
  const user = `other-${test.info().project.name}`
  createAccount(user)
  await signIn(page, user)
  await page.getByRole("link", { name: "Answer the questions" }).click()
  await expect(page).toHaveURL(/\/style$/)
  const question = page.getByRole("heading", { level: 2 })
  const tap = (name: string) =>
    page.getByRole("button", { name, exact: true }).click()
  const own = page.getByLabel("Your answer")
  await expect(question).toContainText("Whose clothes")
  await tap("Men's")

  // Left empty, "Other" is the same as skipping.
  await expect(question).toContainText("put on a sweater")
  await tap("Other")
  await expect(own).toBeFocused()
  await own.fill("  ")
  await expect(page.getByRole("button", { name: "Next" })).toBeHidden()
  await tap("Skip")

  await expect(question).toContainText("put on a jacket")
  await tap("Other")
  await own.fill("20 °C, or when it's windy")
  await shot(page, "style-other")
  await own.press("Enter")
  await expect(question).toContainText("both, a sweater and a jacket")
  await expect(own).toBeHidden()

  // Going back shows the words, and tapping another answer replaces them.
  await tap("Back")
  await expect(own).toHaveValue("20 °C, or when it's windy")
  await expect(question).toBeFocused()
  await tap("19 °C")
  await expect(question).toContainText("both, a sweater and a jacket")
  await tap("Back")
  await expect(own).toBeHidden()
  await tap("Other")
  await own.fill("20 °C, or when it's windy")
  await tap("Next")
  await tap("Skip")
  await tap("Skip")
  await tap("Skip")

  // With several answers, it counts as one of them.
  await expect(question).toContainText("How do you like to dress?")
  for (const style of ["Relaxed", "Classic", "Other"]) await tap(style)
  await expect(page.getByRole("button", { name: "Edgy" })).toBeDisabled()
  await own.fill("Like a 70s film")
  await shot(page, "style-other-taste")
  await tap("Next")
  for (let i = 0; i < 3; i++) await tap("Skip")

  await page.reload()
  await expect(
    page.getByRole("button", { name: "put on a sweater" })
  ).toContainText("Not answered")
  await expect(
    page.getByRole("button", { name: "like to dress" })
  ).toContainText("Relaxed, Classic, Like a 70s film")
  await shot(page, "style-other-list")
  await tap("Done")
  await openOptions(page)
  await expect(page.getByText("Jacket below:")).toContainText(
    "Jacket below: 20 °C, or when it's windy · Style: Relaxed, Classic, Like a 70s film"
  )
})

test("lets them turn the style questions down", async ({ page }) => {
  const user = `later-${test.info().project.name}`
  createAccount(user)
  await signIn(page, user)
  await page.getByRole("button", { name: "Not now" }).click()
  await expect(page.getByRole("button", { name: "Not now" })).toBeHidden()
  await page.reload()
  await expect(page.getByLabel("Describe the event")).toBeVisible()
  await expect(page.getByRole("button", { name: "Not now" })).toBeHidden()
  await page.evaluate(() => window.scrollTo(0, 0))
  await go(page, "Your style")
  await expect(page.getByText("Whose clothes do you mostly")).toBeVisible()
})

test("plans for the weather, a number of ideas and a trip", async ({
  page,
  context,
}) => {
  const user = `trip-${test.info().project.name}`
  createAccount(user, "--admin")
  await signIn(page, user)
  await go(page, "Settings")
  await page.getByLabel("AI provider").selectOption("fake")
  await page.getByRole("button", { name: "Save and check" }).click()
  await expect(page.getByText("Saved and connected")).toBeVisible()
  await page.getByRole("link", { name: "Back to the closet" }).click()

  const event = page.getByLabel("Describe the event")
  const cards = page.getByRole("article")
  const ask = page.getByRole("button", { name: "Give me outfit ideas" })
  // Says no to sharing a location.
  await event.fill("2 ideas for date night")
  await ask.click()
  await expect(cards).toHaveCount(2)
  await expect(cards.first()).toContainText("no forecast without a location")
  await expect(page.getByText("name your town")).toBeVisible()
  await shot(page, "no-location")
  await expect(page.getByText("Open-Meteo")).toBeHidden()

  await context.grantPermissions(["geolocation"])
  await context.setGeolocation({ latitude: 25.68, longitude: -100.31 })
  await event.fill("5 ideas for date night")
  await ask.click()
  await expect(cards).toHaveCount(5)
  await expect(cards.first()).toContainText("rain, 2 to 8 °C")
  await expect(page.getByText("name your town")).toBeHidden()
  await expect(page.getByText("average of the same dates")).toBeHidden()
  await expect(page.getByText("Open-Meteo")).toBeVisible()

  await event.fill("Let's plan a 7 day trip to Paris")
  await ask.click()
  await expect(page.getByLabel("First day")).toBeFocused()
  const day = (n: number) =>
    new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
  await page.getByLabel("First day").fill(day(10))
  await expect(page.getByLabel("Last day")).toHaveValue(day(16))
  await page.waitForTimeout(500) // the smooth scroll to the question
  await shot(page, "trip-dates")
  await expect(cards).toHaveCount(5)
  await page.getByRole("button", { name: "Plan the outfits" }).click()
  await expect(cards).toHaveCount(7)
  await expect(page.getByLabel("First day")).toBeHidden()
  await expect(cards.first()).toContainText(/Day 1 · .* · Paris · rain, 2 to 8/)
  await expect(cards.last()).toContainText(/Day 7 · .*usually cloudy, 1 to 7/)
  await expect(page.getByText("average of the same dates")).toBeVisible()
  await page.waitForTimeout(700)
  await shot(page, "trip")
  await cards.last().scrollIntoViewIfNeeded()
  await shot(page, "trip-end")
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)

  await event.fill("A trip to Rome")
  await ask.click()
  await page.getByRole("button", { name: "I don't know yet" }).click()
  await expect(cards).toHaveCount(3)
  await expect(cards.first()).toContainText("Day 1 · Rome")
})

test("suggests outfits, changes one, finds more and stops", async ({
  page,
}) => {
  const user = `ideas-${test.info().project.name}`
  createAccount(user, "--admin")
  await signIn(page, user)
  await go(page, "Settings")
  await page.getByLabel("AI provider").selectOption("fake")
  await page.getByRole("button", { name: "Save and check" }).click()
  await expect(page.getByText("Saved and connected")).toBeVisible()
  await page.getByRole("link", { name: "Back to the closet" }).click()

  const news = page.locator("main form").first().getByRole("status").last()
  await page.getByRole("button", { name: "Give me outfit ideas" }).click()
  await expect(news).toContainText("Describe the event first")

  // Pinning leads on to describing the event.
  await page.getByRole("button", { name: "Black oversized blazer" }).click()
  await page.getByRole("button", { name: "Build an outfit around" }).click()
  await expect(page.getByLabel("Describe the event")).toBeFocused()
  await expect(page.getByText("Must include: Black oversized")).toBeVisible()
  await page.getByRole("button", { name: "Date night" }).click()
  await expect(news).toBeEmpty()
  await openOptions(page)
  await page.getByRole("button", { name: "Surprise me" }).click()
  await page.getByLabel("Setting or venue").fill("Snow")
  await page.getByLabel("Always keep in mind").fill("No high heels")
  await page.getByLabel("Setting or venue").focus()
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible()
  await shot(page, "ideas-form")
  // Phones show everything to fill in before the button.
  if (test.info().project.name === "phone") {
    const top = async (locator: Locator) => (await locator.boundingBox())!.y
    expect(
      await top(page.getByRole("button", { name: "Give me outfit ideas" }))
    ).toBeGreaterThan(await top(page.getByLabel("Always keep in mind")))
    // The examples share one line, on small phones too.
    const examples = page
      .getByRole("group", { name: "Examples" })
      .getByRole("button")
    for (const width of [360, 375, 390]) {
      await page.setViewportSize({ width, height: 844 })
      // The text takes a moment to change size.
      await expect
        .poll(
          async () =>
            (await top(examples.first())) - (await top(examples.last()))
        )
        .toBe(0)
    }
    // Folded, they still say what was chosen.
    const options = page.getByRole("button", { name: "Options" })
    await options.click()
    await expect(options).toContainText("Surprise me · Snow")
    await expect(page.getByLabel("Setting or venue")).toBeHidden()
    await shot(page, "ideas-folded")
  }

  await page.getByRole("button", { name: "Give me outfit ideas" }).click()
  const cards = page.getByRole("article")
  await expect(cards).toHaveCount(3)
  await expect(news).toContainText("Your ideas are ready")
  for (const card of await cards.all()) {
    await expect(card).toContainText("Black oversized blazer")
  }
  // The piece and the weather were for these ideas, so they leave the form.
  const mustInclude = page.getByText("Must include: Black oversized")
  const builtAround = page.getByText("Built around: Black oversized blazer")
  await expect(builtAround).toBeVisible()
  await expect(page.getByText("Setting or venue: Snow")).toBeVisible()
  await expect(mustInclude).toBeHidden()
  await expect(page.locator("#weather")).toHaveValue("")
  await page.waitForTimeout(700) // the smooth scroll to the ideas
  await shot(page, "ideas")

  await cards.nth(1).getByRole("textbox").fill("flats")
  await cards.nth(1).getByRole("button", { name: "Change it" }).click()
  await expect(cards.nth(1)).toContainText("You asked for: flats")
  await expect(cards).toHaveCount(3)
  await page.getByRole("button", { name: "Three more ideas" }).click()
  await expect(cards).toHaveCount(6)
  for (const card of (await cards.all()).slice(3)) {
    await expect(card).toContainText("Black oversized blazer")
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)

  // Everything is still there after coming back.
  await page.reload()
  await expect(cards).toHaveCount(6)
  await expect(page.getByLabel("Describe the event")).toHaveValue("Date night")
  await openOptions(page)
  await expect(page.getByLabel("Always keep in mind")).toHaveValue(
    "No high heels"
  )
  await expect(builtAround).toBeVisible()
  await expect(mustInclude).toBeHidden()

  // The model comes from the server's own list.
  await go(page, "Settings")
  await page.getByLabel("AI provider").selectOption("compatible")
  await page.getByLabel("Server address").fill("http://slow.test/v1")
  await page.getByRole("button", { name: "Save and check" }).click()
  await expect(page.getByText("Saved and connected")).toBeVisible()
  await page.getByLabel("Model for outfit ideas").selectOption("slow-1")
  await shot(page, "models")
  await page.getByRole("button", { name: "Save and check" }).click()
  await expect(
    page.getByRole("button", { name: "Save and check" })
  ).toBeEnabled()
  await page.reload()
  await expect(page.getByLabel("Model for outfit ideas")).toHaveValue("slow-1")
  await page.getByRole("link", { name: "Back to the closet" }).click()

  await page.getByRole("button", { name: "Black oversized blazer" }).click()
  await page.getByRole("button", { name: "Build an outfit around" }).click()
  await openOptions(page)
  await page.getByLabel("Setting or venue").fill("Rain")
  await page.getByRole("button", { name: "Give me outfit ideas" }).click()
  await expect(news).toContainText("Going through the closet")
  await expect(
    page.getByRole("button", { name: "Three more ideas" })
  ).toBeDisabled()
  await shot(page, "ideas-working")
  await page.getByRole("button", { name: "Stop" }).click()
  await expect(news).toBeEmpty()
  // Nothing came of it, so there is no need to choose them again.
  await expect(mustInclude).toBeVisible()
  await expect(page.getByLabel("Setting or venue")).toHaveValue("Rain")

  // News about one look shows on its card, not up at the form.
  await cards.nth(1).getByRole("textbox").fill("add a bag")
  await cards.nth(1).getByRole("button", { name: "Change it" }).click()
  await expect(cards.nth(1).getByRole("status")).toContainText("Changing that")
  await expect(news).toBeEmpty()
  await cards.nth(1).scrollIntoViewIfNeeded()
  await shot(page, "change-working")
  await page.getByRole("button", { name: "Stop" }).click()
  await expect(cards.nth(1).getByRole("status")).toBeEmpty()
  await expect(cards).toHaveCount(6)
  await expect(
    page.getByRole("button", { name: "Give me outfit ideas" })
  ).toBeEnabled()

  // A failure pops up, and can be tried again from there.
  await page.getByLabel("Describe the event").fill("Nonsense party")
  await page.getByRole("button", { name: "Give me outfit ideas" }).click()
  const popUp = page.getByRole("alertdialog")
  await expect(popUp).toContainText("No outfit ideas this time")
  await expect(popUp).toContainText("The AI tried twice")
  await shot(page, "ideas-failed")
  await popUp.getByRole("button", { name: "Try again" }).click()
  await expect(popUp).toBeHidden()
  await expect(popUp).toBeVisible()
  await popUp.getByRole("button", { name: "Close" }).click()
  await expect(popUp).toBeHidden()
  await expect(news).toContainText("The AI tried twice")
  await expect(cards).toHaveCount(6)
  await page.reload()
  await expect(news).toContainText("The AI tried twice")
  await expect(popUp).toBeHidden()
})

test("saves, rejects and wears looks", async ({ page }) => {
  const user = `looks-${test.info().project.name}`
  createAccount(user, "--admin")
  await signIn(page, user)
  await go(page, "Settings")
  await page.getByLabel("AI provider").selectOption("fake")
  await page.getByLabel("Clean up new photos").selectOption("off")
  await page.getByRole("button", { name: "Save and check" }).click()
  await expect(page.getByText("Saved and connected")).toBeVisible()
  await page.getByRole("link", { name: "Back to the closet" }).click()

  const saved = page.getByRole("main")
  const back = page.getByRole("link", { name: "Back to the closet" })
  await go(page, "Saved looks")
  await expect(page).toHaveURL(/\/looks$/)
  await expect(saved).toContainText("Save an idea you like")
  await back.click()
  await page
    .getByLabel("Add photos of clothes")
    .setInputFiles([
      photo("sideways.jpg"),
      photo("sideways.heic"),
      photo("sideways.jpg"),
    ])
  const rail = page.getByRole("group", { name: "Clothes in the closet" })
  const plain = rail.getByRole("button", { name: "Pretend blue shirt" })
  await expect(plain).toHaveCount(3, { timeout: 15_000 })
  for (const [name, type] of [
    ["Red dress", "Dresses"],
    ["Green dress", "Dresses"],
    ["Black boots", "Shoes"],
  ]) {
    await plain.first().click()
    await page.getByLabel("Name").fill(name)
    await page.getByLabel("Type").selectOption(type)
    await page.getByRole("button", { name: "Save changes" }).click()
    await expect(rail.getByRole("button", { name })).toBeVisible()
    await expect(page.getByRole("dialog")).toBeHidden()
  }

  await page.getByLabel("Describe the event").fill("Dinner with Ana")
  await page.getByRole("button", { name: "Give me outfit ideas" }).click()
  const ideas = page
    .getByRole("region", { name: "Try one of these" })
    .getByRole("article")
  await expect(ideas).toHaveCount(2)
  await page.waitForTimeout(700) // the smooth scroll to the ideas
  await shot(page, "idea-buttons")

  await ideas.first().getByRole("button", { name: "Save look" }).click()
  await expect(
    ideas.first().getByRole("button", { name: "Saved", exact: true })
  ).toBeDisabled()
  await ideas.last().getByRole("button", { name: "Not for me" }).click()
  await expect(ideas).toHaveCount(1)
  // A mistake can be undone, even after coming back.
  const undo = page.getByRole("button", { name: "Undo turning down" })
  await expect(undo).toBeFocused()
  await page.reload()
  await undo.click()
  await expect(ideas).toHaveCount(2)
  const reject = ideas.last().getByRole("button", { name: "Not for me" })
  await expect(reject).toBeFocused()
  await reject.click()
  await undo.scrollIntoViewIfNeeded()
  await shot(page, "undo")

  // New ideas clear the screen, but what was turned down has its own page.
  await page.getByLabel("Describe the event").fill("Lunch")
  await page.getByRole("button", { name: "Give me outfit ideas" }).click()
  await expect(undo).toHaveCount(0)
  await expect(ideas).toHaveCount(1)
  await go(page, "Not for me (1)")
  const rejected = page.getByRole("article")
  await expect(rejected).toContainText("Dinner with Ana")
  await expect(rejected).toContainText("Nothing here was chosen for style")
  await expect(rejected.getByRole("img")).toHaveCount(2)
  await shot(page, "not-for-me")
  await undo.click()
  await expect(rejected).toHaveCount(0)
  await expect(page.getByRole("status")).toBeFocused()
  await page.getByRole("link", { name: "See your ideas" }).click()
  await expect(ideas).toHaveCount(2)
  await expect(ideas.last()).toContainText("Dinner with Ana")
  await page.evaluate(() => scrollTo(0, 0))
  await shot(page, "links")
  if (test.info().project.name === "phone") {
    await page.getByRole("button", { name: "Menu" }).click()
    await expect(page.getByRole("menuitem")).toHaveCount(6)
    await shot(page, "menu")
    await page.emulateMedia({ colorScheme: "dark" })
    await shot(page, "menu-dark")
    await page.emulateMedia({ colorScheme: "light" })
    await page.keyboard.press("Escape")
    await expect(page.getByRole("button", { name: "Menu" })).toBeFocused()
  }

  await go(page, "Saved looks (1)")
  await expect(page).toHaveURL(/\/looks$/)
  await expect(saved).toContainText("Dinner with Ana")
  await saved.getByRole("button", { name: "I wore this" }).click()
  const worn = saved.getByLabel("Worn on")
  await expect(worn).toHaveValue(/^\d{4}-\d\d-\d\d$/)
  await worn.fill("2026-12-24")
  await shot(page, "saved")

  // A look outlives its pieces.
  await back.click()
  await rail.getByRole("button", { name: "Black boots" }).click()
  await page.getByRole("button", { name: "Remove from closet" }).click()
  await page.getByRole("button", { name: "Remove it" }).click()
  await expect(page.getByRole("dialog")).toBeHidden()
  await go(page, "Saved looks (1)")
  await expect(page).toHaveURL(/\/looks$/)
  await expect(saved).toContainText("One piece is no longer in the closet")
  await page.reload()
  await expect(worn).toHaveValue("2026-12-24")
  await page.emulateMedia({ colorScheme: "dark" })
  await shot(page, "saved-gone")
  await page.emulateMedia({ colorScheme: "light" })
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)

  await saved.getByRole("button", { name: "Not worn" }).click()
  await expect(saved.getByRole("button", { name: "I wore this" })).toBeVisible()
  await saved.getByRole("button", { name: "Remove", exact: true }).click()
  await page.getByRole("button", { name: "Yes, remove it" }).click()
  await expect(saved).toContainText("Save an idea you like")
})

test("only the admin sees settings", async ({ page }) => {
  const user = `plain-${test.info().project.name}`
  createAccount(user)
  await signIn(page, user)
  await expect(newsOf(page)).toContainText("sample clothes")
  if (test.info().project.name === "phone") {
    await page.getByRole("button", { name: "Menu" }).click()
    await expect(page.getByRole("menuitem")).toHaveCount(5)
  }
  await expect(page.getByText("Settings", { exact: true })).toHaveCount(0)
  expect((await page.goto("/settings"))?.status()).toBe(404)
})

test("can be installed, and tells the server how it is", async ({
  request,
}) => {
  // All of this works without signing in, and says nothing private.
  const health = await request.get("/healthz")
  expect([health.status(), await health.text()]).toEqual([200, "ok"])
  const manifest = await (await request.get("/manifest.webmanifest")).json()
  expect(manifest).toMatchObject({ display: "standalone", start_url: "/" })
  for (const { src } of manifest.icons) {
    const icon = await request.get(src)
    expect(icon.headers()["content-type"]).toBe("image/png")
  }
  expect((await request.get("/apple-icon.png")).status()).toBe(200)
})

test("tries something on before buying it", async ({ page }) => {
  const user = `buying-${test.info().project.name}`
  createAccount(user, "--admin")
  await signIn(page, user)
  await go(page, "Settings")
  await page.getByLabel("AI provider").selectOption("fake")
  await page.getByLabel("Clean up new photos").selectOption("off")
  await page.getByRole("button", { name: "Save and check" }).click()
  await expect(page.getByText("Saved and connected")).toBeVisible()
  await page.getByRole("link", { name: "Back to the closet" }).click()

  const rail = page.getByRole("group", { name: "Clothes in the closet" })
  await page
    .getByLabel("Add photos of clothes")
    .setInputFiles(photo("sideways.jpg"))
  await rail.getByRole("button", { name: "Pretend blue shirt" }).click()
  await page.getByLabel("Name").fill("Blue jeans")
  await page.getByLabel("Type").selectOption("Bottoms")
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(rail.getByRole("button", { name: "Blue jeans" })).toBeVisible()

  await page.getByRole("link", { name: "Thinking of buying" }).click()
  await expect(page).toHaveURL(/\/buying$/)
  await shot(page, "buying-empty")
  const add = page.getByLabel("Add a photo of something you may buy")
  const items = page.getByRole("article", { name: "Pretend blue shirt" })
  await add.setInputFiles(photo("sideways.heic"))
  await expect(items).toContainText("1 good outfit with 1 piece you own", {
    timeout: 15_000,
  })
  await expect(items).toContainText("Consider how often you'd wear it")
  await expect(items).toContainText("The closest you own")
  await expect(items.getByRole("article")).toContainText("Pretend party")
  await shot(page, "buying")
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)
  await items.getByRole("article").scrollIntoViewIfNeeded()
  await shot(page, "buying-look")

  // Not in the closet yet.
  await page.getByRole("link", { name: "Back to the closet" }).click()
  await expect(rail.getByRole("button")).toHaveCount(1)
  await shot(page, "buying-link")
  if (test.info().project.name === "phone") {
    // Both buttons stay on one line, even on small phones.
    const top = async (name: string) =>
      (await page.locator("header").getByText(name).boundingBox())!.y
    await page.setViewportSize({ width: 360, height: 740 })
    expect(await top("Thinking of buying (1)")).toBe(await top("Add clothes"))
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true)
    await page.setViewportSize({ width: 390, height: 844 })
  }
  await page.getByRole("link", { name: "Thinking of buying (1)" }).click()

  await add.setInputFiles(photo("sideways.jpg"))
  await expect(items).toHaveCount(2, { timeout: 15_000 })
  await expect(items.first()).toContainText("1 good outfit", {
    timeout: 15_000,
  })
  await items.first().getByText("Not what this is?").click()
  await items.first().getByLabel("really?").fill("Cream henley")
  await shot(page, "buying-correct")
  await items.first().getByRole("button", { name: "Correct it" }).click()
  const henley = page.getByRole("article", { name: "Cream henley" })
  await expect(henley.first()).toContainText("1 good outfit", {
    timeout: 15_000,
  })
  await henley.first().getByRole("button", { name: "Not buying it" }).click()
  await page.getByRole("button", { name: "Yes, forget it" }).click()
  await expect(items).toHaveCount(1)

  await items.getByRole("button", { name: "I bought it" }).click()
  await shot(page, "buying-bought")
  await page.getByRole("button", { name: "Keep the outfits" }).click()
  await expect(items).toHaveCount(0)
  await page.getByRole("link", { name: "Back to the closet" }).click()
  await expect(
    rail.getByRole("button", { name: "Pretend blue shirt" })
  ).toBeVisible()
  await go(page, "Saved looks (1)")
  await expect(page.getByRole("article")).toContainText("Pretend blue shirt")
})

test("shows a look on a mannequin", async ({ page, browser }) => {
  const user = `mannequin-${test.info().project.name}`
  createAccount(user, "--admin")
  await signIn(page, user)
  await go(page, "Settings")
  await page.getByLabel("AI provider").selectOption("fake")
  await page.getByLabel("Clean up new photos").selectOption("fake")
  await page.getByRole("button", { name: "Save and check" }).click()
  await expect(page.getByText("Saved and connected")).toBeVisible()
  await page.getByRole("link", { name: "Back to the closet" }).click()

  await page
    .getByLabel("Add photos of clothes")
    .setInputFiles(photo("sideways.jpg"))
  const rail = page.getByRole("group", { name: "Clothes in the closet" })
  await rail.getByRole("button", { name: "Pretend blue shirt" }).click()
  await page.getByLabel("Name").fill("Red dress")
  await page.getByLabel("Type").selectOption("Dresses")
  await page.getByRole("button", { name: "Save changes" }).click()
  await expect(rail.getByRole("button", { name: "Red dress" })).toBeVisible()

  await page.getByLabel("Describe the event").fill("Dinner with Ana")
  await page.getByRole("button", { name: "Give me outfit ideas" }).click()
  const look = page
    .getByRole("region", { name: "Try one of these" })
    .getByRole("article")
  await expect(look).toHaveCount(1)
  await page.waitForTimeout(700) // the smooth scroll to the ideas
  await shot(page, "mannequin-button")
  await look.getByRole("button", { name: "See it on a mannequin" }).click()
  const picture = page.getByRole("img", {
    name: "A mannequin wearing Red dress",
  })
  await expect(picture).toBeVisible({ timeout: 15_000 })
  await expect
    .poll(() => picture.evaluate((i) => (i as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0)
  await shot(page, "mannequin")

  // Only for whoever owns the look.
  const src = await picture.getAttribute("src")
  const stranger = await browser.newContext()
  expect(
    (await stranger.request.get(new URL(src!, page.url()).href)).status()
  ).toBe(404)
  await stranger.close()

  await look.getByRole("button", { name: "Clothes", exact: true }).click()
  await expect(picture).toBeHidden()
  await look.getByRole("button", { name: "Save look" }).click()
  await go(page, "Saved looks (1)")
  await expect(picture).toBeVisible()
  await expect(
    page.getByRole("button", { name: "Dress it again" })
  ).toBeVisible()
})

test("turns articles and pictures into tips", async ({ page, browser }) => {
  const user = `inspiration-${test.info().project.name}`
  createAccount(user, "--admin")
  await signIn(page, user)
  await go(page, "Settings")
  await page.getByLabel("AI provider").selectOption("fake")
  await page.getByRole("button", { name: "Save and check" }).click()
  await expect(page.getByText("Saved and connected")).toBeVisible()
  await page.getByRole("link", { name: "Back to the closet" }).click()
  await expect(
    page.getByRole("group", { name: "Clothes in the closet" })
  ).toBeVisible()
  if (test.info().project.name === "desktop") {
    // The narrowest screen that shows the links instead of the menu.
    await page.setViewportSize({ width: 1024, height: 720 })
  }
  await shot(page, "inspiration-link")

  await go(page, "Inspiration")
  await expect(page).toHaveURL(/\/inspiration$/)
  await page.getByLabel("Text of an article").fill("Brown is back. ".repeat(99))
  await shot(page, "inspiration-empty")
  await page.getByRole("button", { name: "Get tips from it" }).click()
  const cards = page.getByRole("article", { name: "Pretend trends" })
  await expect(cards).toHaveCount(1, { timeout: 15_000 })
  await expect(page.getByLabel("Text of an article")).toHaveValue("")

  await cards.getByLabel("Tip 1").fill("Brown with navy")
  await cards.getByLabel("Tip 2").fill("")
  await cards.getByRole("button", { name: "Use these tips" }).click()
  await expect(cards).toContainText("Your stylist goes by these since")
  await expect(cards.getByRole("listitem")).toHaveText(["Brown with navy"])
  await page.reload()
  await expect(cards.getByRole("listitem")).toHaveText(["Brown with navy"])

  await page
    .getByLabel("Add pictures or screenshots")
    .setInputFiles([photo("sideways.heic"), photo("sideways.jpg")])
  await expect(cards).toHaveCount(3, { timeout: 15_000 })
  const pictures = page.getByRole("img", { name: "The picture you added" })
  await expect(pictures).toHaveCount(2)
  const picture = pictures.first()
  await expect
    .poll(() => picture.evaluate((i) => (i as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0)
  await shot(page, "inspiration")
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true)

  // Only for whoever added it.
  const src = await picture.getAttribute("src")
  const stranger = await browser.newContext()
  expect(
    (await stranger.request.get(new URL(src!, page.url()).href)).status()
  ).toBe(404)
  await stranger.close()

  await cards.first().getByRole("button", { name: "Remove" }).click()
  await page.getByRole("button", { name: "Yes, remove it" }).click()
  await expect(cards).toHaveCount(2)
})
