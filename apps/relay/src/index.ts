import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { createNodeWebSocket } from "@hono/node-ws";
import { handleWebSocket } from "./ws/handler.js";

const app = new Hono();
const { injectWebSocket, upgradeWebSocket } = createNodeWebSocket({ app });

// Health check
app.get("/", (c) => c.json({ status: "ok", name: "Connecting Ring Relay" }));

// WebSocket endpoint
app.get("/ws", upgradeWebSocket(handleWebSocket));

const port = Number(process.env.PORT) || 3001;

const server = serve({ fetch: app.fetch, port }, (info) => {
  console.log(`🔗 Connecting Ring Relay running on http://0.0.0.0:${info.port}`);
  console.log(`   WebSocket: ws://0.0.0.0:${info.port}/ws`);
});

injectWebSocket(server);
