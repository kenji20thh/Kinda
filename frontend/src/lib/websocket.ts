"use client";

import { siteConfig } from "@/config/site.config";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type MessageHandler = (data: any) => void;
let ws: WebSocket | null = null;
const listeners: Set<MessageHandler> = new Set();

export function initWebSocket(userId: number) {
  // reuse a socket that is open or still connecting
  if (
    ws &&
    (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)
  ) {
    return ws;
  }

  const socket = new WebSocket(`${siteConfig.domain.replace(/^http/, "ws")}/ws`);
  ws = socket;

  socket.onopen = () => console.log("WebSocket connected for user", userId);

  socket.onmessage = (event) => {
    let data;
    try {
      data = JSON.parse(event.data);
    } catch (err) {
      console.error("Error parsing WebSocket message:", err);
      return;
    }
    listeners.forEach((listener) => listener(data));
  };

  socket.onclose = () => {
    console.log("WebSocket closed for user", userId);
    // a late close of an old socket must not drop the new one
    if (ws === socket) ws = null;
  };

  return socket;
}

// Listeners outlive the socket, so it is safe to subscribe before it connects.
// Returns the function that unsubscribes.
export const addMessageListener = (handler: MessageHandler) => {
  listeners.add(handler);
  return () => {
    listeners.delete(handler);
  };
};

export const closeWebSocket = () => {
  if (ws) {
    ws.close();
    ws = null;
  }
};
