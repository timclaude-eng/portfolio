// Invented data: 100 orders and the events a broken tracking setup might send for them.
(function (root) {
  "use strict";
  const DOUBLE = new Set([12, 26, 48, 64, 83]);
  const NO_SHIPPING = new Set([22, 51, 74]);
  const orders = ["order_id,total,currency,payment_method,consent"];
  const events = ["order_id,event_id,value,currency,source"];

  for (let i = 0; i < 100; i++) {
    const id = 1001 + i;
    const total = 24.9 + ((i * 37) % 90);
    const paypal = i % 5 === 0;
    const declined = i % 12 === 7;
    orders.push(`#${id},${total.toFixed(2)},USD,${paypal ? "PayPal" : "Card"},${declined ? "declined" : "granted"}`);

    if (declined || i % 10 === 0 || i === 38) continue; // never tracked
    const value = (NO_SHIPPING.has(i) ? total - 6.9 : total).toFixed(2);
    events.push(`${id},purchase-${id},${value},USD,browser`);
    if (DOUBLE.has(i)) events.push(`${id},srv-${id}-x,${value},USD,server`); // IDs differ: counted twice
    else if (i % 3 === 1) events.push(`${id},purchase-${id},${value},USD,server`); // same ID: counted once
  }
  events.push("999,purchase-999,1.00,USD,browser"); // a test order that isn't in the export

  const api = { orders: orders.join("\n"), events: events.join("\n") };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.SampleData = api;
})(typeof window !== "undefined" ? window : globalThis);
