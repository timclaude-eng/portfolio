# Portfolio

Working tools for e-commerce, built with AI coding tools. Open `index.html` to view it. There is nothing to install.

## Order Reconciler

`demos/order-reconciler` compares a store's order export with its tracking events and shows:

- orders that were never tracked
- orders counted more than once, because their events have different or no event IDs
- values that don't match the store
- events with no matching order
- payment methods or consent choices that lose far more orders than average

In the sample, 100 orders and 87 reported conversions look like a gap of 13. Five double counts and one stray event hide the real number: 19 orders were never tracked.

Run the tests with Node 18 or later:

```
cd demos/order-reconciler
node --test
```

**Limits:** it matches on order ID only, reads CSV files rather than live store data, and its patterns are leads to check, not proof of a cause.

This is a demo project with invented data, built with Claude Code.
