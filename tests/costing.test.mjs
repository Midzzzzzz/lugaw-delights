// Menu costing (owner.html → Costing): only the owner reads or saves it
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";

const env = await initializeTestEnvironment({ projectId: "demo-lugaw",
  firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8"), host: "127.0.0.1", port: 8080 } });
await env.clearFirestore();
let pass = 0, fail = 0;
const t = async (n, f) => { try { await f(); pass++; console.log("  ok  ", n); } catch (e) { fail++; console.log("  FAIL", n, e?.message || e); } };
const as = (u, p = "password") => env.authenticatedContext(u, { firebase: { sign_in_provider: p } }).firestore();
await env.withSecurityRulesDisabled(async c => {
  await setDoc(doc(c.firestore(), "admins/owner"), { name: "Owner" });
  await setDoc(doc(c.firestore(), "sellers/s1"), { name: "S", phone: "09170000001", email: "", status: "approved" });
});
const o = as("owner"), s = as("s1");
const cost = (over = {}) => ({ ings: [{ id: "c1", name: "Egg", unit: "pcs", qty: 30, price: 250 }], uses: { L01: { c1: 1 } }, margin: 50, updatedAt: serverTimestamp(), ...over });
await t("owner saves the costing", () => assertSucceeds(setDoc(doc(o, "costing/main"), cost())));
await t("owner reads it", () => assertSucceeds(getDoc(doc(o, "costing/main"))));
await t("another id refused", () => assertFails(setDoc(doc(o, "costing/other"), cost())));
await t("earning 0% refused", () => assertFails(setDoc(doc(o, "costing/main"), cost({ margin: 0 }))));
await t("earning 95% refused", () => assertFails(setDoc(doc(o, "costing/main"), cost({ margin: 95 }))));
await t("gas and staff a day saved", () => assertSucceeds(setDoc(doc(o, "costing/main"), cost({ over: [{ id: "o1", name: "Gas", price: 150 }], servings: 80 }))));
await t("servings not a whole number refused", () => assertFails(setDoc(doc(o, "costing/main"), cost({ servings: 1.5 }))));
await t("gas and staff not a list refused", () => assertFails(setDoc(doc(o, "costing/main"), cost({ over: { a: 1 } }))));
await t("other fields refused", () => assertFails(setDoc(doc(o, "costing/main"), cost({ x: 1 }))));
await t("seller can't read it", () => assertFails(getDoc(doc(s, "costing/main"))));
await t("seller can't save it", () => assertFails(setDoc(doc(s, "costing/main"), cost())));
await t("customer can't read it", () => assertFails(getDoc(doc(as("c", "anonymous"), "costing/main"))));
console.log(`\n${pass} passed, ${fail} failed`); await env.cleanup(); process.exit(fail ? 1 : 0);
