import { useState, useEffect, useRef, useCallback } from "react";
import type { ClientEvent, ServerEvent } from "@connecting-ring/protocol";

/**
 * React hook for managing WebSocket connection to the Relay server.
 */
export function useRelay(
  url: string,
  identity: {
    pubkey: string;
    privateKey: string;
    displayName: string;
    aiProvider: string;
  },
  onEvent: (event: ServerEvent) => void,
) {
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  // Reconnection
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout>>();
  const reconnectAttempts = useRef(0);

  const connect = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) return;

    const ws = new WebSocket(url);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      reconnectAttempts.current = 0;
      console.log("[Relay] Connected");

      // Authenticate
      ws.send(JSON.stringify({
        type: "auth",
        pubkey: identity.pubkey,
        signature: "mvp-no-sig", // Simplified for MVP
        timestamp: Date.now(),
      }));

      // Update profile
      ws.send(JSON.stringify({
        type: "profile:update",
        displayName: identity.displayName,
        aiProvider: identity.aiProvider,
      }));
    };

    ws.onmessage = (evt) => {
      try {
        const event = JSON.parse(evt.data) as ServerEvent;
        onEventRef.current(event);
      } catch (err) {
        console.error("[Relay] Failed to parse message:", err);
      }
    };

    ws.onclose = () => {
      setConnected(false);
      console.log("[Relay] Disconnected");

      // Reconnect with exponential backoff
      const delay = Math.min(1000 * 2 ** reconnectAttempts.current, 30000);
      reconnectAttempts.current++;
      reconnectTimeoutRef.current = setTimeout(connect, delay);
    };

    ws.onerror = (err) => {
      console.error("[Relay] Error:", err);
    };
  }, [url, identity]);

  useEffect(() => {
    connect();
    return () => {
      clearTimeout(reconnectTimeoutRef.current);
      wsRef.current?.close();
    };
  }, [connect]);

  // Keepalive ping every 30s
  useEffect(() => {
    const interval = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "ping" }));
      }
    }, 30000);
    return () => clearInterval(interval);
  }, []);

  const send = useCallback((event: ClientEvent) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(event));
    } else {
      console.warn("[Relay] Cannot send, not connected");
    }
  }, []);

  return { connected, send };
}
