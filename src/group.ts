import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { Commerce, Problem, type ProfileType, type User } from "./commerce.js";

const guestInput = z.object({
  name: z.string().trim().min(1).max(60),
  diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]),
  allergens: z.array(z.string().trim().min(1)).max(20).default([]),
  cuisine: z.string().trim().max(60).default(""),
  max_spice: z.number().int().min(0).max(5).default(5),
});
type MemberRow = {
  id: string;
  group_id: string;
  user_id: string | null;
  name: string;
  profile: string;
  cuisine: string;
  max_spice: number;
};
type GroupRow = {
  id: string;
  owner_id: string;
  code: string;
  city: string;
  budget: number;
  revision: number;
  placed_order_id: string | null;
};
type ItemRow = { member_id: string; dish_id: string; quantity: number };

export class GroupOrders {
  constructor(private c: Commerce) {
    c.db.exec(`
      CREATE TABLE IF NOT EXISTS groups(id TEXT PRIMARY KEY,owner_id TEXT NOT NULL REFERENCES users(id),code TEXT NOT NULL UNIQUE,city TEXT NOT NULL,budget REAL NOT NULL,revision INTEGER NOT NULL DEFAULT 0,placed_order_id TEXT);
      CREATE TABLE IF NOT EXISTS group_members(id TEXT PRIMARY KEY,group_id TEXT NOT NULL REFERENCES groups(id),user_id TEXT REFERENCES users(id),name TEXT NOT NULL,profile TEXT NOT NULL,cuisine TEXT NOT NULL DEFAULT '',max_spice INTEGER NOT NULL DEFAULT 5,UNIQUE(group_id,user_id));
      CREATE TABLE IF NOT EXISTS group_items(group_id TEXT NOT NULL REFERENCES groups(id),member_id TEXT NOT NULL REFERENCES group_members(id),dish_id TEXT NOT NULL,quantity INTEGER NOT NULL,PRIMARY KEY(group_id,member_id,dish_id));
      CREATE TABLE IF NOT EXISTS group_previews(id TEXT PRIMARY KEY,group_id TEXT NOT NULL REFERENCES groups(id),owner_id TEXT NOT NULL REFERENCES users(id),signature TEXT NOT NULL,expires INTEGER NOT NULL,used INTEGER NOT NULL DEFAULT 0);
    `);
  }
  private group(id: string): GroupRow {
    const row = this.c.db.prepare("SELECT * FROM groups WHERE id=?").get(id) as
      GroupRow | undefined;
    if (!row) throw new Problem(404, "Group not found");
    return row;
  }
  private members(groupId: string): MemberRow[] {
    return this.c.db
      .prepare("SELECT * FROM group_members WHERE group_id=? ORDER BY rowid")
      .all(groupId) as MemberRow[];
  }
  private access(actor: User, group: GroupRow, ownerOnly = false) {
    if (
      actor.id !== group.owner_id &&
      (ownerOnly || !this.members(group.id).some((m) => m.user_id === actor.id))
    )
      throw new Problem(403, "Group access denied");
  }
  private profile(member: MemberRow): ProfileType {
    return member.user_id
      ? this.c.user(member.user_id).profile
      : (JSON.parse(member.profile) as ProfileType);
  }
  private state(group: GroupRow) {
    const members = this.members(group.id);
    const allAllergens = [
      ...new Set(members.flatMap((m) => this.profile(m).allergens)),
    ];
    const rows = this.c.db
      .prepare(
        "SELECT member_id,dish_id,quantity FROM group_items WHERE group_id=? ORDER BY rowid",
      )
      .all(group.id) as ItemRow[];
    const selections = members.map((member) => {
      const profile = this.profile(member);
      const proxy: User = {
        id: member.user_id ?? member.id,
        profile: { ...profile, city: group.city, allergens: allAllergens },
        revision: 0,
      };
      const items = rows
        .filter((row) => row.member_id === member.id)
        .map((row) => {
          const dish = this.c.menu.get(row.dish_id);
          if (!dish)
            throw new Problem(422, "Group contains an unavailable dish");
          return {
            ...this.c.dishInfo(proxy, dish),
            quantity: row.quantity,
            subtotal: dish.price * row.quantity,
          };
        });
      return {
        id: member.id,
        user_id: member.user_id,
        name: member.name,
        diet: profile.diet,
        allergens: profile.allergens,
        cuisine: member.cuisine,
        max_spice: member.max_spice,
        items,
        subtotal: items.reduce((sum, item) => sum + item.subtotal, 0),
      };
    });
    const total = selections.reduce((sum, member) => sum + member.subtotal, 0);
    return {
      id: group.id,
      code: group.code,
      city: group.city,
      budget: group.budget,
      remaining: group.budget - total,
      total,
      owner_id: group.owner_id,
      placed_order_id: group.placed_order_id,
      allergens: allAllergens,
      members: selections,
    };
  }
  private validated(group: GroupRow) {
    const state = this.state(group);
    if (!state.members.some((m) => m.items.length))
      throw new Problem(400, "Group cart is empty");
    if (state.total > group.budget)
      throw new Problem(422, "Group total exceeds shared budget");
    for (const member of state.members) {
      const row = this.members(group.id).find((m) => m.id === member.id)!;
      if (row.user_id && this.profile(row).city !== group.city)
        throw new Problem(422, "A member is in a different city");
      for (const item of member.items) {
        if (
          !item.eligible ||
          !item.restaurant_open ||
          this.c.rest.get(item.restaurant_id)?.city !== group.city ||
          item.spice_level > member.max_spice ||
          (member.cuisine &&
            !this.c.rest
              .get(item.restaurant_id)
              ?.cuisine.toLowerCase()
              .includes(member.cuisine.toLowerCase()))
        )
          throw new Problem(
            422,
            "Group selection conflicts with a member preference, allergy or availability",
          );
      }
    }
    return state;
  }
  private signature(group: GroupRow) {
    const state = this.validated(group);
    const revisions = this.members(group.id).map((m) =>
      m.user_id ? this.c.user(m.user_id).revision : 0,
    );
    return createHash("sha256")
      .update(JSON.stringify([group.revision, revisions, state]))
      .digest("hex");
  }
  private bump(id: string) {
    this.c.db
      .prepare("UPDATE groups SET revision=revision+1 WHERE id=?")
      .run(id);
  }
  create(actor: User, budget: number, name: string) {
    if (!Number.isFinite(budget) || budget <= 0 || budget > 100000)
      throw new Problem(400, "Invalid shared budget");
    const label = z.string().trim().min(1).max(60).parse(name);
    return this.c.transaction(() => {
      const id = randomUUID();
      const code = randomBytes(9).toString("base64url");
      this.c.db
        .prepare(
          "INSERT INTO groups(id,owner_id,code,city,budget) VALUES(?,?,?,?,?)",
        )
        .run(id, actor.id, code, actor.profile.city, budget);
      this.c.db
        .prepare(
          "INSERT INTO group_members(id,group_id,user_id,name,profile) VALUES(?,?,?,?,?)",
        )
        .run(randomUUID(), id, actor.id, label, JSON.stringify(actor.profile));
      return this.state(this.group(id));
    });
  }
  latest(actor: User) {
    const row = this.c.db
      .prepare(
        "SELECT g.* FROM groups g JOIN group_members m ON m.group_id=g.id WHERE m.user_id=? ORDER BY g.rowid DESC LIMIT 1",
      )
      .get(actor.id) as GroupRow | undefined;
    return row ? this.state(row) : null;
  }
  join(actor: User, code: string, name: string) {
    const row = this.c.db
      .prepare("SELECT * FROM groups WHERE code=?")
      .get(code.trim()) as GroupRow | undefined;
    if (!row) throw new Problem(404, "Group code not found");
    if (row.placed_order_id)
      throw new Problem(409, "Group order already placed");
    if (actor.profile.city !== row.city)
      throw new Problem(422, "Join with a profile in the group city");
    const label = z.string().trim().min(1).max(60).parse(name);
    if (this.members(row.id).some((m) => m.user_id === actor.id))
      return this.state(row);
    return this.c.transaction(() => {
      if (this.members(row.id).length >= 20)
        throw new Problem(422, "Group is full");
      this.c.db
        .prepare(
          "INSERT INTO group_members(id,group_id,user_id,name,profile) VALUES(?,?,?,?,?)",
        )
        .run(
          randomUUID(),
          row.id,
          actor.id,
          label,
          JSON.stringify(actor.profile),
        );
      this.validatedOrEmpty(row);
      this.bump(row.id);
      return this.state(this.group(row.id));
    });
  }
  get(actor: User, id: string) {
    const group = this.group(id);
    this.access(actor, group);
    return this.state(group);
  }
  addGuest(actor: User, id: string, input: unknown) {
    const group = this.group(id);
    this.access(actor, group, true);
    if (group.placed_order_id)
      throw new Problem(409, "Group order already placed");
    const guest = guestInput.parse(input);
    const profile = this.c.normalizedProfile({
      city: group.city,
      budget: group.budget,
      diet: guest.diet,
      allergens: guest.allergens,
    });
    return this.c.transaction(() => {
      if (this.members(id).length >= 20)
        throw new Problem(422, "Group is full");
      this.c.db
        .prepare(
          "INSERT INTO group_members(id,group_id,user_id,name,profile,cuisine,max_spice) VALUES(?,?,NULL,?,?,?,?)",
        )
        .run(
          randomUUID(),
          id,
          guest.name,
          JSON.stringify(profile),
          guest.cuisine,
          guest.max_spice,
        );
      this.validatedOrEmpty(group);
      this.bump(id);
      return this.state(this.group(id));
    });
  }
  updateBudget(actor: User, id: string, budget: number) {
    const group = this.group(id);
    this.access(actor, group, true);
    if (group.placed_order_id)
      throw new Problem(409, "Group order already placed");
    if (!Number.isFinite(budget) || budget <= 0 || budget > 100000)
      throw new Problem(400, "Invalid shared budget");
    return this.c.transaction(() => {
      this.c.db
        .prepare("UPDATE groups SET budget=? WHERE id=?")
        .run(budget, id);
      this.validatedOrEmpty(this.group(id));
      this.bump(id);
      return this.state(this.group(id));
    });
  }
  private validatedOrEmpty(group: GroupRow) {
    try {
      this.validated(group);
    } catch (e) {
      if (!(e instanceof Problem && e.message === "Group cart is empty"))
        throw e;
    }
  }
  suggestions(actor: User, id: string, memberId: string, query: string) {
    const group = this.group(id);
    this.access(actor, group);
    const member = this.members(id).find((m) => m.id === memberId);
    if (!member) throw new Problem(404, "Member not found");
    const profile = this.profile(member);
    const allergens = [
      ...new Set(this.members(id).flatMap((m) => this.profile(m).allergens)),
    ];
    const proxy: User = {
      id: actor.id,
      revision: 0,
      profile: { ...profile, city: group.city, allergens },
    };
    return this.c.search(proxy, {
      query: query.slice(0, 80),
      cuisine: member.cuisine,
      max_spice: member.max_spice,
      max_price: group.budget,
      limit: 30,
    }).dishes;
  }
  setItem(
    actor: User,
    id: string,
    memberId: string,
    dishId: string,
    quantity: number,
  ) {
    const group = this.group(id);
    this.access(actor, group);
    if (group.placed_order_id)
      throw new Problem(409, "Group order already placed");
    const member = this.members(id).find((m) => m.id === memberId);
    if (!member) throw new Problem(404, "Member not found");
    if (actor.id !== group.owner_id && member.user_id !== actor.id)
      throw new Problem(
        403,
        "Only the member or organizer can edit this selection",
      );
    if (!Number.isInteger(quantity) || quantity < 0 || quantity > 100)
      throw new Problem(400, "Invalid quantity");
    if (!this.c.menu.has(dishId)) throw new Problem(404, "Dish not found");
    return this.c.transaction(() => {
      if (quantity === 0)
        this.c.db
          .prepare(
            "DELETE FROM group_items WHERE group_id=? AND member_id=? AND dish_id=?",
          )
          .run(id, memberId, dishId);
      else
        this.c.db
          .prepare(
            "INSERT INTO group_items VALUES(?,?,?,?) ON CONFLICT(group_id,member_id,dish_id) DO UPDATE SET quantity=excluded.quantity",
          )
          .run(id, memberId, dishId, quantity);
      this.validatedOrEmpty(group);
      this.bump(id);
      return this.state(this.group(id));
    });
  }
  preview(actor: User, id: string) {
    const group = this.group(id);
    this.access(actor, group, true);
    if (group.placed_order_id)
      throw new Problem(409, "Group order already placed");
    return this.c.transaction(() => {
      const state = this.validated(group);
      const confirmationId = randomUUID();
      const expires = Date.now() + 5 * 60_000;
      this.c.db
        .prepare(
          "INSERT INTO group_previews(id,group_id,owner_id,signature,expires) VALUES(?,?,?,?,?)",
        )
        .run(confirmationId, id, actor.id, this.signature(group), expires);
      return {
        ...state,
        confirmation_id: confirmationId,
        expires_at: new Date(expires).toISOString(),
        requires_additional_confirmation: state.total > 2000,
      };
    });
  }
  place(actor: User, id: string, confirmationId: string, high = false) {
    const group = this.group(id);
    this.access(actor, group, true);
    return this.c.transaction(() => {
      if (group.placed_order_id)
        throw new Problem(409, "Group order already placed");
      const preview = this.c.db
        .prepare(
          "SELECT * FROM group_previews WHERE id=? AND group_id=? AND owner_id=?",
        )
        .get(confirmationId, id, actor.id) as
        { signature: string; expires: number; used: number } | undefined;
      if (
        !preview ||
        preview.used ||
        preview.expires <= Date.now() ||
        preview.signature !== this.signature(group)
      )
        throw new Problem(
          409,
          "Invalid, expired, used or stale group confirmation; preview again",
        );
      const state = this.validated(group);
      if (state.total > 2000 && !high)
        throw new Problem(
          422,
          "Additional confirmation required for totals above ₹2,000",
        );
      const orderId = randomUUID();
      const cart = {
        items: state.members.flatMap((m) =>
          m.items.map((item) => ({ ...item, member_name: m.name })),
        ),
        total: state.total,
        eta_minutes: Math.max(
          0,
          ...state.members.flatMap((m) => m.items.map((i) => i.eta_minutes)),
        ),
        currency: "INR",
        budget: state.budget,
        group: {
          id,
          members: state.members.map((m) => ({ name: m.name, items: m.items })),
        },
      };
      this.c.db
        .prepare("INSERT INTO orders(id,user_id,cart,placed) VALUES(?,?,?,?)")
        .run(orderId, actor.id, JSON.stringify(cart), Date.now());
      this.c.db
        .prepare("UPDATE group_previews SET used=1 WHERE id=?")
        .run(confirmationId);
      this.c.db
        .prepare("UPDATE groups SET placed_order_id=? WHERE id=?")
        .run(orderId, id);
      return this.c.track(actor, orderId);
    });
  }
}
