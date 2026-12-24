import test from "node:test";
import assert from "node:assert/strict";
import { Commerce, Problem } from "../src/commerce.js";
import { GroupOrders } from "../src/group.js";
import { createApp } from "../src/server.js";
import { once } from "node:events";

const profile = (city = "Bengaluru", allergens: string[] = []) => ({
  city,
  diet: "veg" as const,
  allergens,
  budget: 5000,
});

test("group selections respect member diets, union allergies, city and shared budget", () => {
  const c = new Commerce(":memory:");
  try {
    const orders = new GroupOrders(c);
    const owner = c.create(profile()).user;
    const outsider = c.create(profile()).user;
    const otherCity = c.create(profile("Mumbai")).user;
    const group = orders.create(owner, 600, "Organizer");
    assert.throws(
      () => orders.get(outsider, group.id),
      (error: unknown) => error instanceof Problem && error.status === 403,
    );
    assert.throws(
      () => orders.join(otherCity, group.code, "Other city"),
      /group city/,
    );
    const guest = orders.addGuest(owner, group.id, {
      name: "Guest",
      diet: "jain",
      allergens: ["peanuts"],
      max_spice: 2,
    });
    const guestId = guest.members[1].id;
    assert.equal(guest.allergens.includes("peanut"), true);
    const suggestions = orders.suggestions(owner, group.id, guestId, "");
    assert.ok(suggestions.length > 0);
    assert.ok(
      suggestions.every(
        (dish) =>
          dish.eligible &&
          dish.jain_friendly &&
          dish.spice_level <= 2 &&
          !dish.allergens.includes("peanut"),
      ),
    );
    const safe = suggestions[0];
    const chosen = orders.setItem(owner, group.id, guestId, safe.id, 1);
    assert.equal(chosen.members[1].items[0].name, safe.name);
    assert.equal(chosen.total, safe.price);
    assert.throws(
      () => orders.setItem(outsider, group.id, guestId, safe.id, 1),
      /access denied/,
    );
    assert.throws(
      () => orders.setItem(owner, group.id, guestId, safe.id, -1),
      /Invalid quantity/,
    );
    assert.throws(
      () => orders.setItem(owner, group.id, guestId, safe.id, 100),
      /shared budget/,
    );
    assert.equal(
      orders.get(owner, group.id).total,
      safe.price,
      "budget failure rolls back",
    );
    const conflicting = c.dishes.find(
      (dish) =>
        dish.allergens.includes("peanut") &&
        c.rest.get(dish.restaurant_id)?.city === group.city &&
        c.rest.get(dish.restaurant_id)?.is_open,
    );
    if (conflicting)
      assert.throws(
        () => orders.setItem(owner, group.id, guestId, conflicting.id, 1),
        /allergy or availability/,
      );
    assert.equal(orders.get(owner, group.id).total, safe.price);
    const preview = orders.preview(owner, group.id);
    orders.setItem(owner, group.id, guestId, safe.id, 2);
    assert.throws(
      () => orders.place(owner, group.id, preview.confirmation_id),
      /stale group confirmation/,
    );
    const fresh = orders.preview(owner, group.id);
    const placed = orders.place(owner, group.id, fresh.confirmation_id);
    assert.equal(placed.status, "PLACED");
    assert.equal(placed.cart.group.members[1].name, "Guest");
    assert.throws(
      () => orders.place(owner, group.id, fresh.confirmation_id),
      /already placed/,
    );
  } finally {
    c.db.close();
  }
});

test("joined users edit only their selections and group placement requires owner plus high-total acknowledgment", () => {
  const c = new Commerce(":memory:");
  try {
    const orders = new GroupOrders(c);
    const owner = c.create(profile()).user;
    const member = c.create(profile()).user;
    const group = orders.create(owner, 5000, "Host");
    const joined = orders.join(member, group.code, "Friend");
    const memberId = joined.members[1].id;
    const dish = orders
      .suggestions(member, group.id, memberId, "")
      .find((item) => item.price >= 101);
    assert.ok(dish);
    const quantity = Math.ceil(2100 / dish.price);
    orders.setItem(member, group.id, memberId, dish.id, quantity);
    assert.throws(
      () => orders.setItem(member, group.id, joined.members[0].id, dish.id, 1),
      /Only the member/,
    );
    assert.throws(() => orders.preview(member, group.id), /access denied/);
    const preview = orders.preview(owner, group.id);
    assert.equal(preview.requires_additional_confirmation, true);
    assert.throws(
      () => orders.place(owner, group.id, preview.confirmation_id),
      /Additional confirmation/,
    );
    c.updateProfile(member, { ...member.profile, allergens: ["dairy"] });
    assert.throws(
      () => orders.place(owner, group.id, preview.confirmation_id, true),
      /selection conflicts|stale group confirmation/,
    );
    c.updateProfile(member, profile());
    const fresh = orders.preview(owner, group.id);
    const placed = orders.place(owner, group.id, fresh.confirmation_id, true);
    assert.equal(placed.cart.total > 2000, true);
    assert.equal(orders.get(member, group.id).placed_order_id, placed.order_id);
  } finally {
    c.db.close();
  }
});

test("adding an allergic member cannot make an existing selection unsafe", () => {
  const c = new Commerce(":memory:");
  try {
    const groups = new GroupOrders(c);
    const owner = c.create(profile()).user;
    const group = groups.create(owner, 3000, "Host");
    const dish = c.dishes.find(
      (item) =>
        item.allergens.length &&
        c.rest.get(item.restaurant_id)?.city === "Bengaluru" &&
        c.rest.get(item.restaurant_id)?.is_open &&
        c.eligible(owner, item),
    );
    assert.ok(dish);
    groups.setItem(owner, group.id, group.members[0].id, dish.id, 1);
    const original = groups.get(owner, group.id);
    assert.throws(
      () =>
        groups.addGuest(owner, group.id, {
          name: "Allergic friend",
          diet: "veg",
          allergens: [dish.allergens[0]],
        }),
      /selection conflicts/,
    );
    assert.equal(groups.get(owner, group.id).members.length, 1);
    assert.equal(groups.get(owner, group.id).total, original.total);
  } finally {
    c.db.close();
  }
});

test("group HTTP endpoints enforce authentication and expose a joinable combined cart", async () => {
  const c = new Commerce(":memory:");
  const server = createApp(c).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const owner = c.create(profile());
    const friend = c.create(profile());
    const outsider = c.create(profile());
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
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    };
    assert.equal((await call("/api/groups/latest")).status, 401);
    assert.equal(
      (
        await call("/api/groups", owner.token, "POST", {
          budget: -1,
          name: "Host",
        })
      ).status,
      400,
    );
    const created = await call("/api/groups", owner.token, "POST", {
      budget: 900,
      name: "Host",
    });
    assert.equal(created.status, 201);
    assert.equal(
      (await call(`/api/groups/${created.body.id}`, outsider.token)).status,
      403,
    );
    const joined = await call("/api/groups/join", friend.token, "POST", {
      code: created.body.code,
      name: "Friend",
    });
    assert.equal(joined.status, 200);
    const suggestions = await call(
      `/api/groups/${created.body.id}/suggestions?member_id=${joined.body.members[1].id}`,
      friend.token,
    );
    assert.ok(suggestions.body.length > 0);
    const item = await call(
      `/api/groups/${created.body.id}/items`,
      friend.token,
      "PUT",
      {
        member_id: joined.body.members[1].id,
        dish_id: suggestions.body[0].id,
        quantity: 1,
      },
    );
    assert.equal(item.status, 200);
    assert.equal(item.body.members[1].items.length, 1);
    assert.equal(
      (
        await call(
          `/api/groups/${created.body.id}/place`,
          owner.token,
          "POST",
          { confirmation_id: "fake" },
        )
      ).status,
      409,
    );
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    c.db.close();
  }
});
