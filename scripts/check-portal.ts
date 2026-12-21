// Run only against a local Compose test stack. Creates fictional bookings on the test provider account.
import assert from "node:assert/strict";
import { chromium } from "playwright";

async function check() {
  const base = new URL(process.env.PORTAL_TEST_URL || "http://127.0.0.1:3000");
  assert.equal(base.hostname, "127.0.0.1");
  const browser = await chromium.launch();
  try {
    const login = await browser.newPage();
    await login.goto(base.href, { waitUntil: "networkidle" });
    await login.getByRole("button", { name: "Continue with test provider" }).press("Enter");
    await login.locator(".hero").waitFor();
    const storageState = await login.context().storageState();
    await login.close();
    for (const [width, service, filter] of [[390, "Hotels", "Breakfast"], [1440, "Flights", "Nonstop"],
      [768, "Hotels", "Spa"], [1024, "Flights", "Meal included"], [320, "Airport cabs", "City sedan"]] as const) {
      const mobile = width < 760;
      const page = await browser.newPage({ viewport: { width, height: 900 }, hasTouch: mobile, isMobile: mobile,
        reducedMotion: "reduce", storageState });
      page.setDefaultTimeout(10000);
      const button = (name: string) => page.getByRole("button", { name, exact: true });
      const errors: string[] = [];
      page.on("pageerror", e => errors.push(e.message));
      if (width === 768) await page.route("**/*", route => route.request().resourceType() === "image" ?
        route.abort() : route.continue());
      await page.goto(base.href, { waitUntil: "networkidle" });
      await page.locator(".hero").waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      if (width === 1024) {
        await page.goto(base.href + "#trips");
        await page.route("**/api/travel", async route => {
          await page.getByText("Loading your account…").waitFor();
          await route.fulfill({ status: 503 });
        }, { times: 1 });
        await page.reload();
        await button("Retry").click();
        await page.locator(".warning").waitFor({ state: "detached" });
        await page.goto(base.href + "#explore");
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 2 });
        await button("Next destinations").press("Enter");
        await button("Save Kochi").waitFor();
        await cdp.send("Emulation.setPageScaleFactor", { pageScaleFactor: 1 });
        await button("Next offers").click();
        await page.locator(".offer").nth(1).click();
        await page.locator('.chips button[aria-pressed=true]').filter({ hasText: filter }).waitFor();
        await page.goBack();
        const city = page.getByRole("combobox", { name: "City or airport code" });
        await city.fill("zzz");
        await page.getByText("No matches.", { exact: false }).waitFor();
        await city.press("Escape");
      }
      if (service === "Hotels") {
        if (mobile) await page.locator(".destination a").first().tap();
        else {
          await button("Heritage").click();
          await button("Save Jodhpur").click();
          await button("Unsave Jodhpur").click();
          await page.getByRole("link", { name: /Jodhpur/ }).click();
        }
        await page.locator(".shortcuts p").waitFor();
        await button("Hotels").click();
        await page.getByLabel("Check-in", { exact: true }).fill("2040-05-01");
        await page.getByLabel("Check-out", { exact: true }).fill("2040-05-04");
      } else if (service === "Airport cabs") {
        await button(service).tap();
        await page.getByLabel("Pickup date").fill("2040-05-01");
      } else {
        await button(service).press("Enter");
        const to = page.getByRole("combobox", { name: "To", exact: true });
        await to.fill(width === 1024 ? "VTZ" : "BLR");
        await to.press("Enter");
        await page.getByLabel("Departure").fill("2040-05-01");
      }
      await button("Add one adult").click();
      await button("Search").click();
      await button(filter).click();
      await page.locator('.chips button[aria-pressed=true]').filter({ hasText: filter }).waitFor();
      const price = await page.locator(".price strong").first().innerText();
      const review = page.locator(".result a").first();
      await review.click();
      assert.equal(await page.locator(".total b").last().innerText(), price);
      if (width === 768) {
        await button("Ask about this hotel").click();
        await button("What’s included?").click();
        await page.getByRole("log").getByText(/Jodhpur.*Spa/).first().waitFor();
        await button("Close assistant").click();
      }
      await page.getByText("Back to results").click();
      assert.equal(await page.locator(".price strong").first().innerText(), price);
      assert.equal(await button(filter).getAttribute("aria-pressed"), "true");
      await review.click();
      if (service === "Hotels") await page.getByLabel("Room type").selectOption("deluxe");
      const total = await page.locator(".total b").last().innerText();
      let savedId: string | undefined;
      if (service === "Airport cabs") {
        // Simulate a lost response after the server commits the first attempt.
        await page.route("**/api/travel", async route => {
          if (route.request().method() !== "POST") return route.continue();
          const response = await route.fetch();
          savedId = (await response.json()).id;
          await route.fulfill({ status: 503, json: { error: "Retry checkout." } });
        }, { times: 1 });
        await button("Confirm booking").click();
        await page.getByText("Retry checkout.").waitFor();
        assert.ok(savedId);
      }
      await button("Confirm booking").click();
      await page.waitForURL(/#trips\/BK\d+$/);
      const id = page.url().split("/").at(-1)!;
      if (savedId) assert.equal(id, savedId);
      await page.reload();
      await button("Ask about this booking").waitFor();
      assert.equal(await page.locator(".total b").last().innerText(), total);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      const receipt = await page.request.get(new URL("/api/travel?receipt=" + id, base).href);
      assert.equal(receipt.status(), 200);
      const amount = total.replace(/\D/g, "");
      assert.ok((await receipt.text()).includes(id + "\nINR " + amount));
      await button("Ask about this booking").click();
      const sent = performance.now();
      await button("Check my payment").click();
      await page.getByRole("log").getByText("INR " + amount, { exact: false }).first().waitFor();
      console.log("Payment answer via SSE", Math.round(performance.now() - sent), "ms");
      if (service === "Airport cabs") {
        await button("Speak to a person").click();
        await page.getByText("In support queue").waitFor();
      }
      await button("Close assistant").press("Enter");
      if (service === "Airport cabs") {
        await button("Sign out").click();
        await page.waitForURL(/\/login$/);
        assert.equal((await page.request.get(receipt.url())).status(), 401);
      }
      assert.deepEqual(errors, []);
      console.log(width, "px booking, receipt and chat passed");
      await page.close();
    }
  } finally { await browser.close(); }
}

check();
