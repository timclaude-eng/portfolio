// Turns a finished listing into a CSV file for Shopify's product import.
// Columns: https://help.shopify.com/en/manual/products/import-export/using-csv
(function (root) {
  "use strict";

  const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const cell = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

  // "M, L" becomes ["M", "L"]. Only commas and semicolons split, so "White and navy" stays one colour.
  function choices(text) {
    const seen = new Map();
    for (const part of String(text || "").split(/[,;]/)) {
      const value = part.trim();
      if (value && !seen.has(value.toLowerCase())) seen.set(value.toLowerCase(), value);
    }
    return [...seen.values()];
  }

  function handle(title) {
    return title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "listing";
  }

  // One row for every size and colour, because Shopify needs a row per variant.
  function variants(listing) {
    const options = [["Size", choices(listing.sizes)], ["Colour", choices(listing.colours)]].filter(([, v]) => v.length);
    if (!options.length) return [[["Title", "Default Title"]]];
    return options.reduce((rows, [name, values]) => rows.flatMap((r) => values.map((v) => [...r, [name, v]])), [[]]);
  }

  function toCsv(draft, listing) {
    const price = Number(listing.price) > 0 ? Number(listing.price).toFixed(2) : "";
    const id = handle(draft.title);
    const details = draft.details.map((d) => `<li>${escapeHtml(d)}</li>`).join("");
    const html = `<p>${escapeHtml(draft.description)}</p>${details && `<ul>${details}</ul>`}`;
    const header = ["Title", "URL handle", "Description", "Vendor", "Published on online store", "Status",
      "Option1 name", "Option1 value", "Option2 name", "Option2 value", "Price"];
    const rows = variants(listing).map((v, i) => {
      const [one, two = ["", ""]] = v;
      const product = i === 0 ? [draft.title, id, html, String(listing.brand || "").trim(), "false", "draft"] : ["", id, "", "", "", ""];
      // Option names go on the first row only, as in Shopify's sample file.
      return [...product, i === 0 ? one[0] : "", one[1], i === 0 ? two[0] : "", two[1], price];
    });
    return [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
  }

  const api = { toCsv, handle };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Shopify = api;
})(typeof window !== "undefined" ? window : globalThis);
