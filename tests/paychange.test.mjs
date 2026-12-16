// A dine-in customer changes how they pay (cash <-> GCash) after the order went to the kitchen, or
// after paying: only a seller, only cash/GCash dine-in orders, the new payment covers the total,
// and the change is logged (who, when, the old way).
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, setDoc, updateDoc, serverTimestamp, deleteField, Timestamp } from "firebase/firestore";

const env = await initializeTestEnvironment({ projectId: "demo-lugaw",
  firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8"), host: "127.0.0.1", port: 8080 } });
await env.clearFirestore();
let pass = 0, fail = 0;
const t = async (n, f) => { try { await f(); pass++; console.log("  ok  ", n); } catch (e) { fail++; console.log("  FAIL", n, e?.message || e); } };
const as = (u, p = "password") => env.authenticatedContext(u, { firebase: { sign_in_provider: p } }).firestore();
const base = (over = {}) => ({ code: "A1", customerUid: "s1", sellerUid: "s1", sellerName: "S", mode: "Dine-in", table: "", notes: "", payment: "Cash",
  items: [{ id: "L01", name: "Plain Lugaw", price: 150, qty: 1 }], subtotal: 150, deliveryFee: 0, boxFee: 0, total: 150, status: "preparing", riderUid: null,
  createdAt: Timestamp.fromMillis(Date.now() - 600000), ...over });
await env.withSecurityRulesDisabled(async c => {
  const f = c.firestore();
  await setDoc(doc(f, "admins/owner"), { name: "Owner" });
  await setDoc(doc(f, "sellers/s1"), { name: "S", phone: "09170000001", email: "", status: "approved" });
  await setDoc(doc(f, "kitchen/k1"), { name: "K", phone: "09170000002", email: "", status: "approved" });
  await setDoc(doc(f, "orders/unpaid"), base());
  await setDoc(doc(f, "orders/cash"), base({ cashGiven: 200, paidTotal: 150 }));
  await setDoc(doc(f, "orders/gcash"), base({ payment: "GCash", paid: true, paidAt: Timestamp.fromMillis(Date.now() - 500000), gcashRef: "ABC12345", paidTotal: 150, status: "completed" }));
  await setDoc(doc(f, "orders/fp"), base({ payment: "Foodpanda", source: "foodpanda", paid: true, paidTotal: 150 }));
  await setDoc(doc(f, "orders/del"), base({ mode: "Delivery", status: "preparing" }));
  await setDoc(doc(f, "orders/cancel"), base({ status: "cancelled" }));
});
const s = as("s1");
const log = (was, to) => ({ payment: to, paymentWas: was, paymentChangedAt: serverTimestamp(), paymentChangedBy: "s1", paymentChangedByName: "S" });
await t("not paid yet: cash -> GCash", () => assertSucceeds(updateDoc(doc(s, "orders/unpaid"), log("Cash", "GCash"))));
await t("paid cash -> GCash received", () => assertSucceeds(updateDoc(doc(s, "orders/cash"), { ...log("Cash", "GCash"), cashGiven: deleteField(), paid: true, paidAt: serverTimestamp(), paidTotal: 150 })));
await t("paid GCash -> cash received", () => assertSucceeds(updateDoc(doc(s, "orders/gcash"), { ...log("GCash", "Cash"), cashGiven: 200, paid: deleteField(), paidAt: deleteField(), gcashRef: deleteField(), paidTotal: 150 })));
await t("back to GCash again", () => assertSucceeds(updateDoc(doc(s, "orders/gcash"), { ...log("Cash", "GCash"), cashGiven: deleteField(), paid: true, paidAt: serverTimestamp(), paidTotal: 150 })));
await t("cash less than the total refused", () => assertFails(updateDoc(doc(s, "orders/gcash"), { ...log("GCash", "Cash"), cashGiven: 100, paid: deleteField(), paidAt: deleteField(), paidTotal: 150 })));
await t("paid order switched without the new payment refused", () => assertFails(updateDoc(doc(s, "orders/gcash"), { ...log("GCash", "Cash"), paid: deleteField(), paidAt: deleteField() })));
await t("without the log refused", () => assertFails(updateDoc(doc(s, "orders/unpaid"), { payment: "Cash" })));
await t("wrong old way in the log refused", () => assertFails(updateDoc(doc(s, "orders/unpaid"), log("Cash", "Cash"))));
await t("can't change the total with it", () => assertFails(updateDoc(doc(s, "orders/unpaid"), { ...log("GCash", "Cash"), total: 10 })));
await t("Foodpanda order refused", () => assertFails(updateDoc(doc(s, "orders/fp"), log("Foodpanda", "Cash"))));
await t("delivery order refused", () => assertFails(updateDoc(doc(s, "orders/del"), log("Cash", "GCash"))));
await t("cancelled order refused", () => assertFails(updateDoc(doc(s, "orders/cancel"), log("Cash", "GCash"))));
await t("kitchen can't", () => assertFails(updateDoc(doc(as("k1"), "orders/unpaid"), { ...log("GCash", "Cash"), paymentChangedBy: "k1" })));
console.log(`\n${pass} passed, ${fail} failed`);
await env.cleanup(); process.exit(fail ? 1 : 0);
