import test from "node:test";
import assert from "node:assert/strict";
import { Commerce, Problem } from "../src/commerce.js";
const setup = () => {
  const c = new Commerce(":memory:");
  const a = c.create({
    diet: "veg",
    allergens: ["peanut"],
    city: "Bengaluru",
    budget: 500,
  });
  const b = c.create({
    diet: "nonveg",
    allergens: [],
    city: "Bengaluru",
    budget: 500,
  });
  return { c, a, b };
};
test("dataset, authentication and safe search", () => {
  const { c, a } = setup();
  assert.equal(c.restaurants.length, 120);
  assert.equal(c.dishes.length, 3000);
  assert.throws(() => c.authenticate("Bearer invalid"));
  assert.equal(c.authenticate("Bearer " + a.token).id, a.user.id);
  const result = c.search(a.user, { max_price: 300 });
  assert.ok(result.dishes.length);
  assert.ok(
    result.dishes.every(
      (d) =>
        d.veg_type === "veg" &&
        !d.allergens.includes("peanut") &&
        d.price <= 300,
    ),
  );
  assert.ok(result.restaurants.every((r) => !Object.hasOwn(r, "description")));
});
test("cart rejects allergens, nonveg and closed restaurants", () => {
  const { c, a } = setup();
  const unsafe = c.dishes.find(
    (d) =>
      c.rest.get(d.restaurant_id)?.city === "Bengaluru" &&
      d.veg_type === "nonveg",
  )!;
  assert.throws(() => c.add(a.user, unsafe.id, 1), Problem);
  const allergen = c.dishes.find(
    (d) =>
      c.rest.get(d.restaurant_id)?.city === "Bengaluru" &&
      d.allergens.includes("peanut"),
  )!;
  assert.throws(() => c.add(a.user, allergen.id, 1), Problem);
  const closed = c.dishes.find(
    (d) =>
      c.rest.get(d.restaurant_id)?.city === "Bengaluru" &&
      !c.rest.get(d.restaurant_id)?.is_open,
  )!;
  assert.throws(() => c.add(a.user, closed.id, 1), Problem);
});
test("confirmation is user-scoped, revision-bound and single-use", () => {
  const { c, a, b } = setup();
  const d = c.search(a.user, { max_price: 300 }).dishes[0];
  c.add(a.user, d.id, 1);
  assert.equal(c.cart(b.user).items.length, 0);
  assert.throws(() => c.place(a.user, "invalid"));
  const p = c.preview(a.user);
  assert.throws(() => c.place(b.user, p.confirmation_id));
  c.add(a.user, d.id, 1);
  assert.throws(() => c.place(a.user, p.confirmation_id));
  const p2 = c.preview(a.user);
  const o = c.place(a.user, p2.confirmation_id);
  assert.equal(o.status, "PLACED");
  assert.throws(() => c.place(a.user, p2.confirmation_id));
  assert.throws(() => c.track(b.user, o.order_id));
  assert.equal(c.cancel(a.user, o.order_id).status, "CANCELLED");
});
test("orders over 2000 require extra confirmation", () => {
  const { c, a } = setup();
  const d = c.search(a.user).dishes[0];
  c.add(a.user, d.id, Math.ceil(2001 / d.price));
  const p = c.preview(a.user);
  assert.ok(p.requires_additional_confirmation);
  assert.throws(() => c.place(a.user, p.confirmation_id));
  assert.equal(c.place(a.user, p.confirmation_id, true).status, "PLACED");
});
