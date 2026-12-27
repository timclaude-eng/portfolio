# Portfolio

Working tools for online shops and small retailers, built with AI coding tools: https://timclaude-eng.github.io/portfolio/

The pages have nothing to install. Run any project's tests with Node 22 or later by running `node --test` in its folder.

## Sales Dashboard

`demos/sales-dashboard` reads a sales file and shows sales over time, profit by product, the busiest days, and products that lose money or have stopped selling. It accepts simple till exports and Shopify's order export. Files stay in the browser.

Rows it can't read are listed with a reason. If a file's dates could be day first or month first, it asks.

**Limits:** it reads one CSV file at a time, profit only covers product cost, and discounts and refunds only count if they're in the file's prices and quantities. The Shopify format was tested with a made-up file, not a real export.

## Enquiry Helper

`demos/enquiry-helper` reads a customer's message, pulls out the details and drafts a reply for a person to check. Nothing is sent automatically.

The AI's answer isn't trusted as it is. Plain code removes a name or budget that isn't in the message, and asks staff to check if the AI says "urgent" without quoting the words that show it. Replies that promise something or use a number the customer didn't are rewritten once, then flagged. If the AI is down, the message goes to a person with any contact details already found.

It shares Listing Helper's Cloudflare Worker, in `demos/listing-helper/server/enquiry.js`. `samples.js` has 10 invented messages with expected answers for measuring the AI.

**Limits:** the checks catch invented details, not every misunderstanding, and they look for common promises, not all of them. It works in English, on one message at a time, and doesn't connect to email. Don't paste real customer details.

## Listing Helper

`demos/listing-helper` helps people who sell clothes online. It finds missing details, warns about unlikely measurements, writes the listing with AI and creates a file in Shopify's import format.

The AI runs on a Cloudflare Worker in `server`. Each draft is checked by plain code and by a second AI call, then rewritten once if anything isn't supported by the seller's facts.

**Limits:** the checks can still miss a made-up detail, the size limits are starting guesses, and the Shopify file hasn't been tried in a real store.

## Stock Tracker

`demos/stock-tracker` shows a small shop what to reorder and roughly how many days of stock are left. Stock can be sold, received or counted, and changes can be undone.

**Limits:** it saves to one browser on one device. A team would need a shared database and logins.

## Shared Stock

**Not online yet:** the code and tests are finished, but the server hasn't been deployed.

`demos/shared-stock` is the Stock Tracker for a whole team. Everyone sees the same numbers, managers can do more than staff, and every change shows who made it.

It's built for a Cloudflare Worker with a D1 (SQLite) database in `server`. The server checks the role on every request. Each change writes its history row and updates the stock in one transaction, so two people can't both sell the last item. Its tests need Node 22.13 or later.

**Limits:** each visitor gets a private sample shop that expires after 24 hours. Sign-in is one click with no password, so a real shop would need proper accounts. Other people's changes take up to about 5 seconds to appear.

## Customer Service

`demos/customer-service` keeps customer questions in one list, with the longest wait first, and flags anyone waiting more than 24 hours.

**Limits:** it doesn't connect to email or chat, and it saves to one browser on one device. Don't enter real customer details.

## Staff Rota

`demos/staff-rota` plans a week of shifts. It finds opening hours with nobody working, stops double bookings and warns when someone is over their hours.

**Limits:** no overnight shifts or holiday requests, breaks count as hours, and it saves to one browser on one device.

## Order Reconciler

`demos/order-reconciler` compares a store's order export with its tracking events and shows:

- orders that were never tracked
- orders counted more than once, because their events have different or no event IDs
- values that don't match the store
- events with no matching order
- payment methods or consent choices that lose far more orders than average

In the sample, 100 orders and 87 reported conversions look like a gap of 13. Five double counts and one stray event hide the real number: 19 orders were never tracked.

**Limits:** it matches on order ID only, reads CSV files rather than live store data, and its patterns are leads to check, not proof of a cause.

These are demo projects with invented data, built with Claude Code.
