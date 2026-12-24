import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { Commerce } from "../src/commerce.js";
import { createApp } from "../src/server.js";
import { contextSuggestions, WeatherService } from "../src/weather.js";

test("live weather suggestions use eligible city dishes and shared profile budget", async () => {
  const now = new Date("2026-12-25T07:00:00.000Z");
  let requests = 0;
  const weather = new WeatherService(
    (async (url: URL) => {
      requests++;
      assert.equal(url.hostname, "api.open-meteo.com");
      assert.equal(url.searchParams.get("timezone"), "UTC");
      return Response.json({
        current: {
          time: "2026-12-25T07:00",
          temperature_2m: 24,
          weather_code: 61,
        },
      });
    }) as typeof fetch,
    () => now.valueOf(),
  );
  const c = new Commerce(":memory:");
  try {
    const account = c.create({
      city: "Delhi",
      diet: "jain",
      allergens: ["gluten"],
      budget: 350,
    });
    const server = createApp(c, weather).listen(0, "127.0.0.1");
    try {
      await once(server, "listening");
      const base =
        "http://127.0.0.1:" + (server.address() as { port: number }).port;
      const unauthorized = await fetch(base + "/api/suggestions");
      assert.equal(unauthorized.status, 401);
      const response = await fetch(base + "/api/suggestions", {
        headers: { Authorization: "Bearer " + account.token },
      });
      assert.equal(response.status, 200);
      const result = (await response.json()) as ReturnType<
        typeof contextSuggestions
      >;
      assert.equal(result.weather.available, true);
      assert.equal(
        result.weather.available && result.weather.condition,
        "rainy",
      );
      const timed = contextSuggestions(c, account.user, result.weather, now);
      assert.equal(timed.meal, "lunch");
      assert.match(timed.prompt, /rainy day in Delhi under ₹350/);
      assert.ok(result.dishes.length > 0);
      assert.ok(
        result.dishes.every(
          (dish) =>
            dish.eligible &&
            dish.restaurant_open &&
            dish.price <= 350 &&
            dish.jain_friendly &&
            !dish.allergens.includes("gluten") &&
            c.rest.get(dish.restaurant_id)?.city === "Delhi",
        ),
      );
      await fetch(base + "/api/suggestions", {
        headers: { Authorization: "Bearer " + account.token },
      });
      assert.equal(requests, 1, "city weather should be cached");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } finally {
    c.db.close();
  }
});

test("weather failures and stale observations fall back without invented conditions", async () => {
  const now = new Date("2026-12-25T07:00:00.000Z");
  const failure = new WeatherService(
    (async () => {
      throw new Error("upstream offline");
    }) as typeof fetch,
    () => now.valueOf(),
  );
  const stale = new WeatherService(
    (async () =>
      Response.json({
        current: {
          time: "2026-12-24T00:00",
          temperature_2m: 12,
          weather_code: 0,
        },
      })) as typeof fetch,
    () => now.valueOf(),
  );
  const invalid = new WeatherService(
    (async () =>
      Response.json({
        current: { time: "bad", temperature_2m: "warm", weather_code: 61 },
      })) as typeof fetch,
    () => now.valueOf(),
  );
  const c = new Commerce(":memory:");
  try {
    const user = c.create({
      city: "Bengaluru",
      diet: "veg",
      allergens: [],
      budget: 300,
    }).user;
    for (const service of [failure, stale, invalid]) {
      const result = contextSuggestions(
        c,
        user,
        await service.current("Bengaluru"),
        now,
      );
      assert.equal(result.weather.available, false);
      assert.doesNotMatch(result.prompt, /rainy|hot weather|cool weather/);
      assert.equal(result.meal, "lunch");
      assert.ok(
        result.dishes.every((dish) => dish.eligible && dish.price <= 300),
      );
    }
    assert.deepEqual(await failure.current("Unknown city"), {
      available: false,
      city: "Unknown city",
      source: "Open-Meteo",
    });
  } finally {
    c.db.close();
  }
});
