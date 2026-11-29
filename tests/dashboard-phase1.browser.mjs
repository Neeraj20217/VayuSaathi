import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import axe from "axe-core";

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ reducedMotion: "reduce", viewport: { width: 390, height: 845 } });
  const initialTime = Date.UTC(2026, 10, 29, 5);
  await page.clock.setFixedTime(initialTime);
  // All API calls are fulfilled in the page. Delayed promises deliberately ignore abort.
  await page.route("**/api/**", (route) => route.abort());
  await page.addInitScript((time) => {
    const city = (id, name) => ({ id, name, latitude: 20, longitude: 78, region: "Fixture" });
    const cities = [city(1, "Delhi"), city(2, "Mumbai"), city(3, "Hyderabad")];
    const pending = {};
    const calls = [];
    window.fixture = { pending, calls, wrongCity: false };
    const pause = (name) => new Promise((resolve) => { pending[name] = resolve; });
    const air = (city) => ({
      city,
      measured: { status: "available", readings: [{
        pollutant: "pm25", value: city.id * 10, unit: "µg/m³", freshness: "recent",
        timestamp: new Date(time - 3 * 3600000 + 15000).toISOString(),
        station: { id: city.id, name: city.name + " monitor", provider: "Fixture", distanceKm: 1 },
      }] },
      modeled: { status: "no-data", readings: [] },
    });
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = new URL(input, location.href);
      if (!url.pathname.startsWith("/api/")) return originalFetch(input, init);
      calls.push(url.pathname + url.search);
      if (url.pathname === "/api/cities") {
        const term = url.searchParams.get("q");
        if (term === "Delhi") await pause("defaultCity");
        if (term === "Unknown") await pause("deduplicatedSearch");
        if (term === "SearchPending") await pause("searchPending");
        if (term === "SearchError") return Response.json({ error: "City search failed fixture" }, { status: 502 });
        if (term === "Goa") return Response.json({ cities: [] });
        if (term === "Rajasthan") {
          return Response.json({ cities: [{ id: 99, name: "Rajgarh", region: "Rajasthan", latitude: 27, longitude: 75 }] });
        }
        if (term === "Hyd") {
          await pause("olderSuggestions");
          return Response.json({ cities: [cities[2]] });
        }
        return Response.json({ cities: cities.filter((item) => item.name === term) });
      }
      if (url.pathname === "/api/air-quality") {
        const id = Number(url.searchParams.get("cityId"));
        if (id === 2 && !window.fixture.fastMumbai) await pause("mumbaiAir");
        return Response.json(air(cities[window.fixture.wrongCity ? 0 : id - 1]));
      }
      if (url.pathname === "/api/recommendations") {
        const { cityId } = JSON.parse(init.body);
        if (window.fixture.holdPlan) await pause("heldPlan");
        const action = { id: "checkBefore", title: "Fixture action", why: "Fixture reason" };
        return Response.json({ air: air(cities[cityId - 1]), plan: {
          basis: "recent-station", source: "gemini", evaluatedAt: time,
          actions: { routine: action, indoor: action, travel: action },
        } });
      }
      throw new Error("Unexpected API route");
    };
  }, initialTime);
  const checkAxe = async (label) => {
    const violations = await page.evaluate(async () => {
      // Sample the settled palette after theme and disclosure transitions.
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const transitions = document.getAnimations().filter((animation) =>
        animation.playState === "running" && Number.isFinite(animation.effect?.getComputedTiming().endTime));
      await Promise.allSettled(transitions.map((animation) => animation.finished));
      const { violations } = await window.axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
      });
      return violations.map(({ id, nodes }) => [id, nodes.map((node) => ({ target: node.target, detail: node.failureSummary }))]);
    });
    assert.deepEqual(violations, [], label + ": " + JSON.stringify(violations));
  };
  const release = async (key) => {
    await page.evaluate(async (key) => {
      window.fixture.pending[key]();
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, key);
  };

  await page.goto(process.env.VAYUSAATHI_BROWSER_URL ?? "http://127.0.0.1:3000/");
  await page.waitForFunction(() => window.fixture.pending.defaultCity);
  await page.addScriptTag({ content: axe.source });
  await page.getByRole("button", { name: "Expand city search" }).click();
  const query = page.getByRole("combobox", { name: /city/i }).first();
  await query.fill("Hyd");
  await page.waitForFunction(() => window.fixture.pending.olderSuggestions);
  await query.fill("Mumbai");
  await page.getByRole("option", { name: /Mumbai/ }).waitFor();
  await release("olderSuggestions");
  assert.equal(await page.getByRole("option", { name: /Hyderabad/ }).count(), 0);
  await query.press("ArrowDown");
  assert.equal(await query.evaluate((el) => {
    const popup = document.getElementById(el.getAttribute("aria-controls"));
    const active = document.getElementById(el.getAttribute("aria-activedescendant"));
    return popup?.getAttribute("role") === "listbox" && !!active && popup.contains(active);
  }), true);
  await checkAxe("open autocomplete");
  await query.press("Enter");
  await page.waitForFunction(() => window.fixture.pending.mumbaiAir);
  await release("defaultCity");
  await page.getByRole("heading", { level: 2, name: "Mumbai", exact: true }).waitFor();
  await page.getByRole("button", { name: "Hyderabad", exact: true }).click();
  await page.getByText(/Hyderabad monitor/).first().waitFor();
  await release("mumbaiAir");
  await page.getByRole("heading", { level: 2, name: "Hyderabad", exact: true }).waitFor();
  assert.equal(await page.getByText(/Mumbai monitor/).count(), 0);
  await page.getByRole("heading", { level: 2, name: "Your household", exact: true }).waitFor();
  await page.getByRole("checkbox", { name: /Children/ }).click();
  await page.getByRole("button", { name: "Generate action plan", exact: true }).click();
  const plan = page.getByRole("region", { name: /Your household action plan/ });
  await plan.getByRole("heading", { level: 2, name: /Hyderabad/ }).waitFor();
  assert.ok(await page.locator(".atmosphere-cloud").count() > 0);
  const calls = await page.evaluate(() => window.fixture.calls.length);
  await page.clock.setFixedTime(initialTime + 60000);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.getByText(/excluded when generating a new plan/i).waitFor();
  await plan.getByText(/Based on recent readings from nearby monitoring stations/).waitFor();
  assert.equal(await page.locator(".atmosphere-cloud").count(), 0);
  assert.equal(await page.evaluate(() => window.fixture.calls.length), calls);
  await page.getByRole("radio", { name: "Dark theme" }).click();
  await page.getByRole("button", { name: "Freshness guide", exact: true }).focus();
  await page.keyboard.press("Enter");
  await checkAxe("freshness guide");
  await page.evaluate(() => { window.fixture.wrongCity = true; });
  await page.getByRole("button", { name: "Refresh air quality readings" }).click();
  await page.getByText("Could not load outdoor readings").waitFor();
  assert.equal(await page.getByText(/Delhi monitor|Hyderabad monitor/).count(), 0);
  await query.fill("Unknown");
  await page.waitForFunction(() => window.fixture.pending.deduplicatedSearch);
  await query.press("Enter");
  await release("deduplicatedSearch");
  assert.equal(await page.evaluate(() => window.fixture.calls.filter((call) => call === "/api/cities?q=Unknown").length), 1);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);

  // Status messages stay readable while the combobox has no selectable options.
  const checkCollapsedList = () => query.evaluate((el) =>
    el.getAttribute("aria-expanded") === "false" &&
    !el.hasAttribute("aria-controls") && !el.hasAttribute("aria-activedescendant")
  );
  await page.getByText(/No matching Indian cities or towns found/).waitFor();
  assert.equal(await checkCollapsedList(), true);
  await checkAxe("autocomplete empty");
  await query.fill("SearchPending");
  await page.getByText("Searching Indian cities and towns…").waitFor();
  assert.equal(await checkCollapsedList(), true);
  await checkAxe("autocomplete searching");
  await release("searchPending");

  await query.fill("SearchError");
  await page.getByRole("alert").filter({ hasText: "City search failed fixture" }).waitFor();
  assert.equal(await checkCollapsedList(), true);
  assert.equal(await query.evaluate((el) => document.getElementById(el.getAttribute("aria-describedby"))?.getAttribute("role")), "alert");
  await checkAxe("autocomplete error");

  await query.fill("Goa");
  await page.getByText("Goa is an Indian state or union territory").waitFor();
  assert.equal(await checkCollapsedList(), true);
  await checkAxe("autocomplete empty state guidance");

  await query.fill("Rajasthan");
  await page.getByRole("option", { name: /Rajgarh/ }).waitFor();
  await query.press("ArrowDown");
  assert.equal(await query.evaluate((el) => {
    const list = document.getElementById(el.getAttribute("aria-controls"));
    const active = document.getElementById(el.getAttribute("aria-activedescendant"));
    return el.getAttribute("aria-expanded") === "true" && list?.getAttribute("role") === "listbox" && !!active && list.contains(active);
  }), true);
  await checkAxe("autocomplete populated state guidance");
  await query.press("Escape");

  // Geolocation flows (permission denied, distant location, nearby metro) and no stale error popover
  await page.evaluate(() => {
    window.fixture.fastMumbai = true;
    window.fixture.wrongCity = false;
    window.fixture.geoResult = { kind: "error" };
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (ok, err) => {
          if (window.fixture.geoResult.kind === "ok") {
            ok({ coords: window.fixture.geoResult.coords });
          } else {
            err(new Error("Denied"));
          }
        },
      },
    });
  });
  const locateBtn = page.getByRole("button", { name: "Use my location" });
  await locateBtn.click();
  await page.getByText(/Could not access your browser location/).waitFor();
  assert.equal(await page.locator("[data-slot='popover-content']").count(), 0);

  await page.evaluate(() => {
    window.fixture.geoResult = { kind: "ok", coords: { latitude: 24.715, longitude: 78.138 } };
  });
  await locateBtn.click();
  await page.getByText(/more than 50 km from our five quick-locate metros/).waitFor();

  await page.evaluate(() => {
    window.fixture.geoResult = { kind: "ok", coords: { latitude: 19.01, longitude: 72.85 } };
  });
  await locateBtn.click();
  await page.getByRole("heading", { level: 2, name: "Mumbai", exact: true }).waitFor();
  await page.getByText("Detected nearby city", { exact: true }).waitFor();
  await page.getByText(/Nearest supported city: Mumbai/).waitFor();
  assert.equal(await page.locator("[data-slot='popover-content']").count(), 0);
  assert.equal(
    await page.evaluate(() => [...document.querySelectorAll(".atmosphere-cloud")].every((el) => getComputedStyle(el).animationPlayState === "paused")),
    true
  );

  // Commute dropdown: zero aria-hidden-focus, focus trap, Escape + option focus restoration, inert cleanup
  const commuteTrigger = page.getByRole("combobox", { name: /Typical commute/i });
  await commuteTrigger.click();
  await page.getByRole("option", { name: /Public transport/ }).waitFor();
  await checkAxe("commute select open");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => Boolean(document.activeElement?.closest("[data-slot='select-content']"))), true);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => document.activeElement?.id === "commute-select");
  assert.equal(await page.evaluate(() => document.querySelectorAll("[inert]").length), 0);

  await commuteTrigger.click();
  await page.getByRole("option", { name: /Public transport/ }).waitFor();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.activeElement?.id === "commute-select");
  assert.equal(await page.evaluate(() => document.querySelectorAll("[inert]").length), 0);

  // Interruption and ownership: preserve existing inert, ignore other overlay markers and restore on unmount.
  await page.evaluate(() => { document.querySelector("footer").inert = true; });
  await commuteTrigger.click();
  await page.getByRole("option", { name: /Public transport/ }).waitFor();
  await page.evaluate(() => {
    const overlay = document.createElement("div");
    overlay.id = "unrelated-overlay-fixture";
    const unrelated = document.createElement("div");
    overlay.append(unrelated);
    document.body.append(overlay);
    unrelated.setAttribute("aria-hidden", "true");
    unrelated.setAttribute("data-aria-hidden", "true");
  });
  assert.equal(await page.evaluate(() => document.querySelector("#unrelated-overlay-fixture > div").inert), false);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await page.waitForFunction(() => document.activeElement?.id === "commute-select");
  assert.equal(await page.evaluate(() => document.querySelector("footer").inert), true);
  await page.evaluate(() => {
    document.querySelector("footer").inert = false;
    document.querySelector("#unrelated-overlay-fixture").remove();
  });

  await commuteTrigger.click();
  await page.getByRole("option", { name: /Public transport/ }).waitFor();
  // Force the tab to change without the Select trigger receiving a dismissal event first.
  await page.locator("[role=tab]").filter({ hasText: "About the data" }).evaluate((tab) =>
    tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 }))
  );
  await page.getByRole("heading", { level: 2, name: "About the data" }).waitFor();
  await page.waitForFunction(() => !document.querySelector("[data-slot=select-content]") &&
    !document.querySelector("[data-vayusaathi-shell] [inert]:not(#city-search-entry)"));
  await page.getByRole("tab", { name: "Air quality & plan" }).click();

  // Switching city cancels in-flight plans; household edits invalidate saved plans; single status live region
  await page.evaluate(() => { window.fixture.holdPlan = true; });
  await page.getByRole("button", { name: "Generate action plan", exact: true }).click();
  await page.getByRole("heading", { level: 2, name: /Creating your household action plan/ }).waitFor();
  assert.equal(await page.locator("[aria-busy='true'][role='status']").count(), 0);
  await checkAxe("loading action plan");
  await page.getByRole("button", { name: "Hyderabad", exact: true }).click();
  await page.getByRole("heading", { level: 2, name: "Personalized household action plan" }).waitFor();
  await release("heldPlan");
  assert.equal(await page.getByText("Fixture action").count(), 0);

  await page.evaluate(() => { window.fixture.holdPlan = false; });
  const generateBtn = page.getByRole("button", { name: "Generate action plan", exact: true });
  await generateBtn.click();
  await page.getByText("Fixture action").first().waitFor();
  await page.getByRole("checkbox", { name: /Older adults/ }).click();
  await page.getByRole("heading", { level: 2, name: "Personalized household action plan" }).waitFor();

  await generateBtn.click();
  await page.getByText("Fixture action").first().waitFor();
  await page.getByRole("radio", { name: /Flexible errands/ }).focus();
  await page.keyboard.press("ArrowRight");
  await page.getByRole("heading", { level: 2, name: "Personalized household action plan" }).waitFor();

  await generateBtn.click();
  await page.getByText("Fixture action").first().waitFor();
  await commuteTrigger.click();
  await page.getByRole("option", { name: /Public transport/ }).click();
  await page.getByRole("heading", { level: 2, name: "Personalized household action plan" }).waitFor();

  // Desktop Light & Dark active nav tab contrast (>= 4.5:1), secondary tabs, and motion-enabled clouds
  const desktop = await browser.newPage({ reducedMotion: "no-preference", viewport: { width: 1280, height: 900 } });
  try {
    await desktop.route("**/api/**", (route) => route.abort());
    await desktop.addInitScript(() => {
      const city = { id: 1, name: "Delhi", region: "National Capital Territory of Delhi", latitude: 28.65, longitude: 77.23 };
      const ts = new Date().toISOString();
      const origFetch = window.fetch.bind(window);
      window.fetch = async (input, init) => {
        const u = new URL(input, location.href);
        if (!u.pathname.startsWith("/api/")) return origFetch(input, init);
        if (u.pathname === "/api/cities") return Response.json({ cities: [city] });
        return Response.json({
          city,
          measured: { status: "available", readings: [{ pollutant: "pm25", value: 140, unit: "µg/m³", freshness: "recent", timestamp: ts, station: { id: 1, name: "ITO", provider: "CPCB", distanceKm: 1 } }] },
          modeled: { status: "no-data", readings: [] },
        });
      };
    });
    await desktop.goto(process.env.VAYUSAATHI_BROWSER_URL ?? "http://127.0.0.1:3000/");
    await desktop.addScriptTag({ content: axe.source });
    await desktop.getByRole("heading", { level: 2, name: "Delhi", exact: true }).waitFor();
    assert.equal(
      await desktop.evaluate(() => [...document.querySelectorAll(".atmosphere-cloud")].every((el) => getComputedStyle(el).animationPlayState === "running")),
      true
    );
    for (const theme of ["Light theme", "Dark theme"]) {
      await desktop.getByRole("radio", { name: theme }).click();
      await desktop.evaluate(async () => {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const anims = document.getAnimations().filter((a) => a.playState === "running" && Number.isFinite(a.effect?.getComputedTiming().endTime));
        await Promise.allSettled(anims.map((a) => a.finished));
      });
      const minNavContrast = await desktop.evaluate(() => {
        const parseRgb = (s) => s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/).slice(1, 4).map(Number);
        const lum = ([r, g, b]) => [r, g, b].reduce((acc, v, i) => {
          const x = v / 255;
          const c = x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
          return acc + c * [0.2126, 0.7152, 0.0722][i];
        }, 0);
        const fg = parseRgb(getComputedStyle(document.querySelector(".header-nav-tab[data-state='active'] .header-nav-label")).color);
        const stops = getComputedStyle(document.querySelector(".header-nav-indicator")).backgroundImage.match(/rgb\([^)]+\)/g).map(parseRgb);
        return Math.min(...stops.map((bg) => (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05)));
      });
      console.log(theme + " active navigation minimum contrast: " + minNavContrast.toFixed(2) + ":1");
      assert.ok(minNavContrast >= 4.5, `${theme} active nav contrast ${minNavContrast} < 4.5`);
      const { violations } = await desktop.evaluate(() =>
        window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] } })
      );
      assert.deepEqual(violations, [], `desktop ${theme}: ${JSON.stringify(violations.map((v) => v.id))}`);
      await desktop.getByRole("tab", { name: "About the data" }).click();
      await desktop.getByRole("heading", { level: 2, name: "About the data" }).waitFor();
      await desktop.getByRole("tab", { name: "Health & safety guide" }).click();
      await desktop.getByRole("heading", { level: 2, name: "Health & safety guide" }).waitFor();
      await desktop.getByRole("tab", { name: "Air quality & plan" }).click();
    }
  } finally {
    await desktop.close();
  }
  console.log("Phase 1 city races, identity, freshness, plan provenance, geolocation, ARIA, contrast and axe states passed.");
} finally {
  await browser.close();
}
