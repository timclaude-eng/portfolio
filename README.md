# Portfolio

Working tools for online shops and small retailers, built with AI coding tools: https://timclaude-eng.github.io/portfolio/

The pages have nothing to install. Run any project's tests with Node 22 or later by running `node --test` in its folder.

## Listing Helper

`demos/listing-helper` helps people who sell clothes online. It finds missing details, warns about unlikely measurements, writes the listing with AI and creates a file in Shopify's import format.

The AI runs on a Cloudflare Worker in `server`. Each draft is checked by plain code and by a second AI call, then rewritten once if anything isn't supported by the seller's facts.

**Limits:** the checks can still miss a made-up detail, the size limits are starting guesses, and the Shopify file hasn't been tried in a real store.

## Stock Tracker

`demos/stock-tracker` shows a small shop what to reorder and roughly how many days of stock are left. Stock can be sold, received or counted, and changes can be undone.

**Limits:** it saves to one browser on one device. A team would need a shared database and logins.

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
