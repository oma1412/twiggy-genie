import test from "node:test";
import assert from "node:assert/strict";
import { Commerce, Problem } from "../src/commerce.js";
import { AgentSession } from "../src/agent.js";

function fake(...messages: any[]) {
  let index = 0;
  return {
    chat: {
      completions: {
        create: async () => ({
          choices: [
            {
              message: messages[index++] ?? {
                role: "assistant",
                content: "Done.",
              },
            },
          ],
          usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
        }),
      },
    },
  } as any;
}
function calls(...items: Array<[string, Record<string, unknown>]>) {
  return {
    role: "assistant",
    content: null,
    tool_calls: items.map(([name, args], i) => ({
      id: "call_" + i,
      type: "function",
      function: { name, arguments: JSON.stringify(args) },
    })),
  };
}
test("agent requires a later explicit confirmation after preview", async () => {
  const c = new Commerce(":memory:");
  try {
    const a = c.create({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    });
    const dish = c.search(a.user, { max_price: 300 }).dishes[0];
    const agent = new AgentSession(
      c,
      a.user,
      fake(
        calls(
          ["add_to_cart", { dish_id: dish.id, quantity: 1 }],
          ["preview_order", {}],
        ),
        { role: "assistant", content: "Ready." },
      ),
      "fake",
    );
    const first = await agent.chat("Order this dish");
    assert.equal(first.confirmation_required, true);
    assert.equal(
      first.tool_calls.filter((t) => t.name === "preview_order").length,
      1,
    );
    assert.throws(() => c.track(a.user), Problem);
    const second = await agent.chat("yes");
    assert.equal(second.confirmation_required, false);
    assert.equal(second.tool_calls[0].name, "place_order");
    assert.equal(c.track(a.user).status, "PLACED");
  } finally {
    c.db.close();
  }
});
test("high totals require two separate affirmative turns", async () => {
  const c = new Commerce(":memory:");
  try {
    const a = c.create({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });
    const dish = c.search(a.user).dishes[0];
    const quantity = Math.ceil(2001 / dish.price);
    const agent = new AgentSession(
      c,
      a.user,
      fake(
        calls(
          ["add_to_cart", { dish_id: dish.id, quantity }],
          ["preview_order", {}],
        ),
        { role: "assistant", content: "Ready." },
      ),
      "fake",
    );
    await agent.chat("Order these for my office");
    const firstYes = await agent.chat("yes");
    assert.equal(firstYes.confirmation_required, true);
    assert.equal(firstYes.tool_calls.length, 0);
    assert.throws(() => c.track(a.user), Problem);
    const secondYes = await agent.chat("yes");
    assert.equal(secondYes.tool_calls[0].name, "place_order");
    assert.equal(c.track(a.user).status, "PLACED");
  } finally {
    c.db.close();
  }
});
test("cart changes invalidate a pending confirmation", async () => {
  const c = new Commerce(":memory:");
  try {
    const a = c.create({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });
    const dish = c.search(a.user).dishes[0];
    const agent = new AgentSession(
      c,
      a.user,
      fake(
        calls(["add_to_cart", { dish_id: dish.id }], ["preview_order", {}]),
        { role: "assistant", content: "Ready." },
        { role: "assistant", content: "Please preview again." },
      ),
      "fake",
    );
    await agent.chat("Order this");
    c.add(a.user, dish.id, 1);
    const answer = await agent.chat("yes");
    assert.equal(
      answer.tool_calls.some((t) => t.name === "place_order"),
      false,
    );
    assert.throws(() => c.track(a.user), Problem);
  } finally {
    c.db.close();
  }
});

test("ambiguous requests ask one question before using tools", async () => {
  const c = new Commerce(":memory:");
  try {
    const a = c.create({
      diet: "veg",
      allergens: [],
      city: "Delhi",
      budget: 500,
    });
    const neverCall = {
      chat: {
        completions: {
          create: async () => {
            throw new Error("model should not be called");
          },
        },
      },
    } as any;
    const agent = new AgentSession(c, a.user, neverCall, "fake");
    const vague = await agent.chat("something nice");
    const quantity = await agent.chat("make it two");
    assert.match(vague.message, /\?$/);
    assert.match(quantity.message, /\?$/);
    assert.equal(vague.tool_calls.length + quantity.tool_calls.length, 0);
  } finally {
    c.db.close();
  }
});

test("a follow-up quantity change invalidates the old preview and creates a new one", async () => {
  const c = new Commerce(":memory:");
  try {
    const a = c.create({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });
    const dish = c.search(a.user).dishes[0];
    const agent = new AgentSession(
      c,
      a.user,
      fake(
        calls(["add_to_cart", { dish_id: dish.id }], ["preview_order", {}]),
        calls(
          ["view_cart", {}],
          ["add_to_cart", { dish_id: dish.id, quantity: 2, mode: "set" }],
          ["preview_order", {}],
        ),
      ),
      "fake",
    );
    const first = await agent.chat("Order this dish");
    const oldId = (
      first.tool_calls.find((t) => t.name === "preview_order")?.result as {
        confirmation_id: string;
      }
    ).confirmation_id;
    const second = await agent.chat("make it two");
    assert.equal(second.confirmation_required, true);
    assert.equal(c.cart(a.user).items[0].quantity, 2);
    assert.throws(() => c.place(a.user, oldId), Problem);
    const placed = await agent.chat("yes, place the simulated order now");
    assert.equal(placed.tool_calls[0].name, "place_order");
  } finally {
    c.db.close();
  }
});

test("explicit ordering receives a server preview after the model adds a dish", async () => {
  const c = new Commerce(":memory:");
  try {
    const a = c.create({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });
    const dish = c.search(a.user).dishes[0];
    const agent = new AgentSession(
      c,
      a.user,
      fake(calls(["add_to_cart", { dish_id: dish.id }])),
      "fake",
    );
    const preview = await agent.chat("Order this dish");
    assert.equal(preview.confirmation_required, true);
    assert.match(preview.message, /Confirm this simulated order\?/);
    assert.equal(
      preview.tool_calls.map((t) => t.name).join(","),
      "add_to_cart,preview_order",
    );
    assert.throws(() => c.track(a.user), Problem);
  } finally {
    c.db.close();
  }
});

test("an empty model answer receives a clear fallback", async () => {
  const c = new Commerce(":memory:");
  try {
    const { user } = c.create({
      diet: "veg",
      allergens: [],
      city: "Delhi",
      budget: 500,
    });
    const agent = new AgentSession(
      c,
      user,
      fake({ role: "assistant", content: "" }),
      "fake",
    );
    const result = await agent.chat("Find food");
    assert.match(result.message, /could not complete/);
    assert.equal(result.confirmation_required, false);
  } finally {
    c.db.close();
  }
});

test("an unpreviewed order request cannot display invented menu alternatives", async () => {
  const c = new Commerce(":memory:");
  try {
    const { user } = c.create({
      diet: "veg",
      allergens: [],
      city: "Pune",
      budget: 500,
    });
    const agent = new AgentSession(
      c,
      user,
      fake({
        role: "assistant",
        content: "Try the imaginary biryani at ₹100.",
      }),
      "fake",
    );
    const result = await agent.chat("Order paneer biryani");
    assert.match(result.message, /could not prepare a matching order/);
    assert.doesNotMatch(result.message, /imaginary/);
    assert.equal(result.confirmation_required, false);
    assert.throws(() => c.track(user), Problem);
  } finally {
    c.db.close();
  }
});

test("the model cannot place an order in its preview turn", async () => {
  const c = new Commerce(":memory:");
  try {
    const a = c.create({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });
    const dish = c.search(a.user).dishes[0];
    let advertised: string[] = [];
    let turn = 0;
    const model = {
      chat: {
        completions: {
          create: async (options: any) => {
            advertised = options.tools.map((tool: any) => tool.function.name);
            return {
              choices: [
                {
                  message:
                    turn++ === 0
                      ? calls(
                          ["add_to_cart", { dish_id: dish.id }],
                          ["preview_order", {}],
                          ["place_order", { confirmation_id: "forged" }],
                        )
                      : { role: "assistant", content: "Ready." },
                },
              ],
            };
          },
        },
      },
    } as any;
    const agent = new AgentSession(c, a.user, model, "fake");
    const first = await agent.chat("Order this dish");
    assert.equal(advertised.includes("place_order"), false);
    assert.equal(first.confirmation_required, true);
    assert.match(
      first.tool_calls.find((t) => t.name === "place_order")?.error ?? "",
      /later user turn/,
    );
    assert.throws(() => c.track(a.user), Problem);
    const second = await agent.chat("yes");
    assert.equal(second.tool_calls[0].name, "place_order");
    assert.equal(c.track(a.user).status, "PLACED");
  } finally {
    c.db.close();
  }
});
