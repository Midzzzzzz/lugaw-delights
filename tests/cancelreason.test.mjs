// A customer cancels their order before the shop accepts it and says why (older apps send no reason).
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, setDoc, updateDoc, Timestamp } from "firebase/firestore";

const env = await initializeTestEnvironment({ projectId: "demo-lugaw",
  firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8"), host: "127.0.0.1", port: 8080 } });
await env.clearFirestore();
let pass = 0, fail = 0;
const t = async (n, f) => { try { await f(); pass++; console.log("  ok  ", n); } catch (e) { fail++; console.log("  FAIL", n, e?.message || e); } };
const as = (u, p = "anonymous") => env.authenticatedContext(u, { firebase: { sign_in_provider: p } }).firestore();
const order = (over = {}) => ({ code: "C1", customerUid: "c1", mode: "Pickup", address: "", notes: "", payment: "Cash",
  items: [{ id: "L01", name: "Plain Lugaw", price: 39, qty: 1 }], subtotal: 39, deliveryFee: 0, boxFee: 0, total: 39, status: "new", riderUid: null,
  createdAt: Timestamp.fromMillis(Date.now() - 60000), ...over });
await env.withSecurityRulesDisabled(async c => {
  for (const id of ["o1", "o2", "o3", "o4", "o5"]) await setDoc(doc(c.firestore(), "orders/" + id), order());
  await setDoc(doc(c.firestore(), "orders/cooking"), order({ status: "preparing" }));
});
const c1 = as("c1"), cancel = (extra = {}) => ({ status: "cancelled", cancelledBy: "customer", ...extra });
await t("customer cancels with a reason", () => assertSucceeds(updateDoc(doc(c1, "orders/o1"), cancel({ cancelReason: "Changed my mind" }))));
await t("an older app cancels without one", () => assertSucceeds(updateDoc(doc(c1, "orders/o2"), cancel())));
await t("empty reason refused", () => assertFails(updateDoc(doc(c1, "orders/o3"), cancel({ cancelReason: "" }))));
await t("reason over 150 letters refused", () => assertFails(updateDoc(doc(c1, "orders/o4"), cancel({ cancelReason: "x".repeat(151) }))));
await t("someone else can't cancel it", () => assertFails(updateDoc(doc(as("c2"), "orders/o5"), cancel({ cancelReason: "x" }))));
await t("can't cancel once the shop started it", () => assertFails(updateDoc(doc(c1, "orders/cooking"), cancel({ cancelReason: "Taking too long" }))));
console.log(`\n${pass} passed, ${fail} failed`);
await env.cleanup(); process.exit(fail ? 1 : 0);
