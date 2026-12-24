import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { Commerce } from "../src/commerce.js";
import { createApp } from "../src/server.js";

test("HTTP signup, profile, filtered catalog and simulated checkout stay isolated", async () => {
  const commerce = new Commerce(":memory:");
  const server = createApp(commerce).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const base =
      "http://127.0.0.1:" + (server.address() as { port: number }).port;
    const call = async (
      path: string,
      token?: string,
      method = "GET",
      body?: unknown,
    ) => {
      const response = await fetch(base + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: response.status, body: (await response.json()) as any };
    };
    const profile = {
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
      address: "Test address",
    };
    const signup = await call("/api/signup", undefined, "POST", {
      email: "browser-test@example.com",
      password: "TestPass123!",
      profile,
    });
    assert.equal(signup.status, 201);
    const token = signup.body.token as string;
    assert.equal(
      (
        await call("/api/login", undefined, "POST", {
          email: "browser-test@example.com",
          password: "TestPass123!",
        })
      ).status,
      200,
    );
    assert.equal(
      (await call("/api/profile", token)).body.profile.address,
      "Test address",
    );
    assert.equal((await call("/api/orders/latest", token)).body, null);
    const updated = await call("/api/profile", token, "PUT", {
      ...profile,
      budget: 600,
    });
    assert.equal(updated.body.profile.budget, 600);
    const directory = await call("/api/restaurant-directory", token);
    assert.equal(directory.status, 200);
    assert.ok(directory.body.length > 0);
    assert.ok(
      directory.body.every(
        (restaurant: any) =>
          restaurant.city === "Bengaluru" && restaurant.is_open,
      ),
    );
    assert.ok(
      directory.body.every(
        (restaurant: any) => !Object.hasOwn(restaurant, "description"),
      ),
    );
    const catalog = await call(
      "/api/restaurants?max_price=300&min_rating=4&max_eta_minutes=60",
      token,
    );
    assert.equal(catalog.status, 200);
    assert.ok(catalog.body.dishes.length > 0);
    assert.ok(
      catalog.body.dishes.every(
        (dish: any) =>
          dish.veg_type === "veg" &&
          !dish.allergens.includes("peanut") &&
          dish.price <= 300 &&
          dish.eta_minutes <= 60,
      ),
    );
    const dish = catalog.body.dishes[0];
    const added = await call("/api/cart", token, "POST", {
      dish_id: dish.id,
      quantity: 1,
    });
    assert.equal(added.body.items.length, 1);
    const other = await call("/api/eval/token", undefined, "POST", profile);
    assert.equal(
      (await call("/api/cart", other.body.token)).body.items.length,
      0,
    );
    const preview = await call("/api/orders/preview", token, "POST");
    assert.ok(preview.body.confirmation_id);
    const wrongUser = await call("/api/orders", other.body.token, "POST", {
      confirmation_id: preview.body.confirmation_id,
    });
    assert.equal(wrongUser.status, 409);
    const placed = await call("/api/orders", token, "POST", {
      confirmation_id: preview.body.confirmation_id,
    });
    assert.equal(placed.body.status, "PLACED");
    assert.equal(
      (await call("/api/orders/latest", token)).body.order_id,
      placed.body.order_id,
    );
    assert.equal((await call("/api/cart", token)).body.items.length, 0);
    assert.equal(
      (
        await call(
          "/api/orders/" + placed.body.order_id + "/cancel",
          token,
          "POST",
        )
      ).body.status,
      "CANCELLED",
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    commerce.db.close();
  }
});

test("chat rate limit returns JSON before another model request", async () => {
  const commerce = new Commerce(":memory:");
  const server = createApp(commerce).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const base =
      "http://127.0.0.1:" + (server.address() as { port: number }).port;
    for (let i = 0; i < 60; i++) {
      const response = await fetch(base + "/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: "hello" }),
      });
      assert.equal(response.status, 401);
    }
    const blocked = await fetch(base + "/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "hello" }),
    });
    assert.equal(blocked.status, 429);
    assert.match(
      ((await blocked.json()) as { error: string }).error,
      /Too many requests/,
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    commerce.db.close();
  }
});
