import test from "node:test";
import { once } from "node:events";
import assert from "node:assert/strict";
import { Commerce } from "../src/commerce.js";
import { createApp } from "../src/server.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
test("real Streamable HTTP MCP client discovers exactly eight tools and calls authorized tools", async () => {
  const c = new Commerce(":memory:");
  const http = createApp(c).listen(0, "127.0.0.1");
  try {
    await once(http, "listening");
    const address = http.address() as { port: number };
    const base = "http://127.0.0.1:" + address.port;
    const res = await fetch(base + "/api/eval/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 300,
      }),
    });
    assert.equal(res.status, 200);
    const { token } = (await res.json()) as any;
    const bad = await fetch(base + "/mcp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(bad.status, 401);
    const client = new Client({ name: "test-mcp-client", version: "1.0.0" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(base + "/mcp"), {
        requestInit: { headers: { Authorization: "Bearer " + token } },
      }),
    );
    try {
      const list = await client.listTools();
      assert.deepEqual(list.tools.map((t) => t.name).sort(), [
        "add_to_cart",
        "cancel_order",
        "get_menu",
        "place_order",
        "preview_order",
        "search_restaurants",
        "track_order",
        "view_cart",
      ]);
      assert.ok(
        list.tools.every(
          (t) =>
            t.inputSchema?.type === "object" &&
            t.outputSchema?.type === "object",
        ),
      );
      const found = await client.callTool({
        name: "search_restaurants",
        arguments: { max_price: 300 },
      });
      assert.equal(found.isError, undefined);
      const dishes = (found.structuredContent as any).dishes;
      assert.ok(dishes.length);
      const added = await client.callTool({
        name: "add_to_cart",
        arguments: { dish_id: dishes[0].id, quantity: 1 },
      });
      assert.equal((added.structuredContent as any).items.length, 1);
      const denied = await client.callTool({
        name: "place_order",
        arguments: { confirmation_id: "invalid" },
      });
      assert.equal(denied.isError, true);
      const preview = await client.callTool({
        name: "preview_order",
        arguments: {},
      });
      const id = (preview.structuredContent as any).confirmation_id;
      const placed = await client.callTool({
        name: "place_order",
        arguments: { confirmation_id: id },
      });
      assert.equal((placed.structuredContent as any).status, "PLACED");
      const tracked = await client.callTool({
        name: "track_order",
        arguments: { order_id: (placed.structuredContent as any).order_id },
      });
      assert.equal((tracked.structuredContent as any).status, "PLACED");
    } finally {
      await client.close();
    }
  } finally {
    if (http.listening)
      await new Promise<void>((resolve, reject) =>
        http.close((err) => (err ? reject(err) : resolve())),
      );
    c.db.close();
  }
});
