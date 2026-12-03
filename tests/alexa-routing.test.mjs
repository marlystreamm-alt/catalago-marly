import test from "node:test";
import assert from "node:assert/strict";
import { alexaOrderEvent, alexaRouting, pendingOrderChannels, readAlexaDestinations } from "../src/lib/notify/alexa-routing.ts";

test("the same event can reach Echo, the Alexa app, both or neither", () => {
  const { echo, app } = readAlexaDestinations({
    order_new: true, order_reminder: false, app: { order_new: false, order_reminder: true },
  });
  const settings = { channelAlexa: true, channelAlexaApp: true, alexaEvents: echo, alexaEventsApp: app };
  assert.deepEqual(alexaRouting(settings, "order_new"), { echo: true, app: false, any: true });
  assert.deepEqual(alexaRouting(settings, "order_reminder"), { echo: false, app: true, any: true });
  assert.deepEqual(alexaRouting(settings, "payment_proof"), { echo: true, app: true, any: true });
  assert.deepEqual(alexaRouting(settings, "backup_failure"), { echo: false, app: false, any: false });
});

test("previous settings preserve Echo stock notices without activating new Alexa routines", () => {
  const { echo, app } = readAlexaDestinations({ order_new: false });
  assert.equal(echo.stock_review, true);
  assert.equal(app.stock_review, false);
  assert.equal(app.renewal_due, false);
  assert.equal(alexaOrderEvent({catalogId:"renewal-wallet-1"}, false), "renewal_due");
  assert.equal(alexaOrderEvent({catalogId:"stock-review-1"}, false), "stock_review");
});

test("unattended orders reach the phone and the chosen Alexa destination once", () => {
  const {echo,app}=readAlexaDestinations({order_reminder:false,app:{order_reminder:true}});
  const settings={channelPush:true,channelAlexa:true,channelAlexaApp:true,
    alexaEvents:echo,alexaEventsApp:app,escalateChannel:"alexa"};
  assert.deepEqual(pendingOrderChannels(settings,false,false),["push","alexa_app"]);
  assert.deepEqual(pendingOrderChannels(settings,true,false),[]);
  assert.deepEqual(pendingOrderChannels(settings,false,true),["push"]);
});
