// Menu costing prices: the price for the earning wanted, and the price to list on Foodpanda
globalThis.document ??= { querySelector: () => null, addEventListener() {}, hidden: false };
globalThis.location ??= { hostname: "localhost", origin: "http://localhost", search: "", href: "http://localhost/" };
const { priceFor, foodpandaPrice, FOODPANDA_FEE, shareInPrice, salesNeeded } = await import("../public/common.js");

let pass = 0, fail = 0;
const t = (n, ok) => { if (ok) { pass++; console.log("  ok  ", n); } else { fail++; console.log("  FAIL", n); } };
t("cost 25, earning 50%: 50 (no box in it)", priceFor(25, 50) === 50);
t("3 eggs at 250 for 30: 50", priceFor(3 * (250 / 30), 50) === 50);
t("part of a peso rounds up: 17.33 at 50% is 35", priceFor(17 + 1 / 3, 50) === 35);
let off = 0; // every 25 centavos to 200 pesos, 1% to 90%, against whole-number maths
for (let m = 1; m <= 90; m++) for (let c = 100; c <= 20000; c += 25) if (priceFor(c / 100, m) !== Math.floor((c + 99 - m) / (100 - m))) off++;
t("never a peso too high or too low", off === 0);
t("Foodpanda keeps 30%", FOODPANDA_FEE === 30);
t("Foodpanda, 50 and a box: 86", foodpandaPrice(50, true) === 86);
t("Foodpanda, 50 with no box (drinks): 72", foodpandaPrice(50, false) === 72);
t("exact amounts don't round up: 70 is 100", foodpandaPrice(70, false) === 100);
t("food 25, rent / staff / gas 30% of sales, profit 20%: 50", priceFor(25, 30 + 20) === 50);
t("food 25, 30% and profit 25%: 56", priceFor(25, 30 + 25) === 56);
t("a share with decimals: 25 at 32.5% + 20% is 53", priceFor(25, 32.5 + 20) === 53);
t("costs at 93% of sales: the price uses 30%, so 25 at 2% profit is 37, not 500", priceFor(25, shareInPrice(93) + 2) === 37);
t("costs at 93% of sales, 20% profit: 50", priceFor(25, shareInPrice(93) + 20) === 50);
t("costs at 18% of sales: the price uses 18%", shareInPrice(18) === 18);
t("no sales yet: 30%", shareInPrice(null) === 30);
t("costs of 6,000 a day need 20,000 a day", salesNeeded(6000) === 20000);
let low = 0; for (let p = 1; p <= 2000; p++) for (const b of [0, 10]) { const l = foodpandaPrice(p, !!b); if (l * 70 < (p + b) * 100 || (l - 1) * 70 >= (p + b) * 100) low++; }
t("after the commission the price and box are always covered, by the lowest whole peso", low === 0);
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
