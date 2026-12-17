// Stocks bought (for the owner's Profit tab): a seller or the owner records them, only the owner
// reads or deletes them, and they're never edited.
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, serverTimestamp } from "firebase/firestore";

const env = await initializeTestEnvironment({ projectId: "demo-lugaw",
  firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8"), host: "127.0.0.1", port: 8080 } });
await env.clearFirestore();
let pass = 0, fail = 0;
const t = async (n, f) => { try { await f(); pass++; console.log("  ok  ", n); } catch (e) { fail++; console.log("  FAIL", n, e?.message || e); } };
const as = (u, p = "password") => env.authenticatedContext(u, { firebase: { sign_in_provider: p } }).firestore();
await env.withSecurityRulesDisabled(async c => {
  await setDoc(doc(c.firestore(), "admins/owner"), { name: "Owner" });
  await setDoc(doc(c.firestore(), "sellers/s1"), { name: "S", phone: "09170000001", email: "", status: "approved" });
  await setDoc(doc(c.firestore(), "kitchen/k1"), { name: "K", phone: "09170000002", email: "", status: "approved" });
});
const buy = (by, over = {}) => ({ date: "2026-12-17", amount: 1250, note: "2 sacks rice", by, byName: "Name", createdAt: serverTimestamp(), ...over });
const s = as("s1"), o = as("owner");
await t("seller records stocks bought", () => assertSucceeds(setDoc(doc(s, "stockBuys/b1"), buy("s1"))));
await t("owner records stocks bought", () => assertSucceeds(setDoc(doc(o, "stockBuys/b2"), buy("owner"))));
await t("zero amount refused", () => assertFails(setDoc(doc(s, "stockBuys/b3"), buy("s1", { amount: 0 }))));
await t("centavos refused", () => assertFails(setDoc(doc(s, "stockBuys/b4"), buy("s1", { amount: 10.5 }))));
await t("no description refused", () => assertFails(setDoc(doc(s, "stockBuys/b5"), buy("s1", { note: "" }))));
await t("bad date refused", () => assertFails(setDoc(doc(s, "stockBuys/b6"), buy("s1", { date: "Dec 17" }))));
await t("in someone else's name refused", () => assertFails(setDoc(doc(s, "stockBuys/b7"), buy("owner"))));
await t("kitchen can't", () => assertFails(setDoc(doc(as("k1"), "stockBuys/b8"), buy("k1"))));
await t("customer can't", () => assertFails(setDoc(doc(as("c", "anonymous"), "stockBuys/b9"), buy("c"))));
await t("seller can't read them", () => assertFails(getDoc(doc(s, "stockBuys/b1"))));
await t("owner reads them", () => assertSucceeds(getDocs(collection(o, "stockBuys"))));
await t("never edited", () => assertFails(updateDoc(doc(o, "stockBuys/b1"), { amount: 1 })));
await t("seller can't delete", () => assertFails(deleteDoc(doc(s, "stockBuys/b1"))));
await t("owner deletes a wrong one", () => assertSucceeds(deleteDoc(doc(o, "stockBuys/b1"))));
console.log(`\n${pass} passed, ${fail} failed`);
await env.cleanup(); process.exit(fail ? 1 : 0);
