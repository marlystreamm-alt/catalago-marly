import test from "node:test";
import assert from "node:assert/strict";
import { subscribeToPush } from "../src/lib/notify/client.ts";

test("activating an already registered phone reuses the subscription unless the server key changed", async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  let subscribed = 0;
  let unsubscribed = 0;
  const key = Buffer.alloc(65);
  key[0] = 4;
  const changed = Buffer.from(key);
  changed[64] = 1;
  const subscription = {
    options: { applicationServerKey: Uint8Array.from(key).buffer },
    toJSON: () => ({ endpoint: "https://push.example.test/sub", keys: { p256dh: "test", auth: "test" } }),
    unsubscribe: async () => { unsubscribed++; return true; },
  };
  const registration = {
    active: { scriptURL: "https://martgor.example.test/push-sw.js" },
    pushManager: {
      getSubscription: async () => subscription,
      subscribe: async () => { subscribed++; return subscription; },
    },
  };
  globalThis.window = { PushManager: {}, Notification: {}, atob: globalThis.atob };
  globalThis.Notification = { requestPermission: async () => "granted" };
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: {
    serviceWorker: { getRegistration: async () => registration, ready: Promise.resolve(registration) },
  } });
  try {
    assert.equal((await subscribeToPush(key.toString("base64url"))).ok, true);
    assert.equal(subscribed, 0);
    assert.equal(unsubscribed, 0);
    assert.equal((await subscribeToPush(changed.toString("base64url"))).ok, true);
    assert.equal(subscribed, 1);
    assert.equal(unsubscribed, 1);
  } finally {
    delete globalThis.window;
    delete globalThis.Notification;
    if (previous) Object.defineProperty(globalThis, "navigator", previous);
    else delete globalThis.navigator;
  }
});
