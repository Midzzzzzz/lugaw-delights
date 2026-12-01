// Menu items a seller switches to Sold out by hand (settings/menuOff): sellers and the owner set it,
// everyone can read it (the customer page hides those items); kitchen staff and customers can't change it.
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
  await setDoc(doc(c.firestore(), "sellers/s2"), { name: "P", phone: "09170000002", email: "", status: "pending" });
  await setDoc(doc(c.firestore(), "kitchen/k1"), { name: "K", phone: "09170000003", email: "", status: "approved" });
});
const off = (by, over = {}) => ({ ids: ["arroz-caldo"], updatedAt: serverTimestamp(), by, byName: "Name", ...over });
await t("seller switches an item to sold out", () => assertSucceeds(setDoc(doc(as("s1"), "settings/menuOff"), off("s1"))));
await t("seller switches it back (empty list)", () => assertSucceeds(setDoc(doc(as("s1"), "settings/menuOff"), off("s1", { ids: [] }))));
await t("seller switches an ingredient to out", () => assertSucceeds(setDoc(doc(as("s1"), "settings/menuOff"), off("s1", { ids: [], ingredients: ["egg"] }))));
await t("seller switches a category to out", () => assertSucceeds(setDoc(doc(as("s1"), "settings/menuOff"), off("s1", { ids: [], ingredients: [], cats: ["dumplings"] }))));
await t("categories not a list refused", () => assertFails(setDoc(doc(as("s1"), "settings/menuOff"), off("s1", { ids: [], cats: "dumplings" }))));
await t("ingredients not a list refused", () => assertFails(setDoc(doc(as("s1"), "settings/menuOff"), off("s1", { ids: [], ingredients: "egg" }))));
await t("in someone else's name refused", () => assertFails(setDoc(doc(as("s1"), "settings/menuOff"), off("s2"))));
await t("extra field refused", () => assertFails(setDoc(doc(as("s1"), "settings/menuOff"), off("s1", { note: "x" }))));
await t("not a list refused", () => assertFails(setDoc(doc(as("s1"), "settings/menuOff"), off("s1", { ids: "arroz-caldo" }))));
await t("pending seller can't", () => assertFails(setDoc(doc(as("s2"), "settings/menuOff"), off("s2"))));
await t("kitchen can't", () => assertFails(setDoc(doc(as("k1"), "settings/menuOff"), off("k1"))));
await t("customer can't", () => assertFails(setDoc(doc(as("c", "anonymous"), "settings/menuOff"), off("c"))));
await t("owner can", () => assertSucceeds(setDoc(doc(as("owner"), "settings/menuOff"), off("owner"))));
await t("customer page reads it", () => assertSucceeds(getDoc(doc(as("c", "anonymous"), "settings/menuOff"))));
console.log(`\n${pass} passed, ${fail} failed`);
await env.cleanup(); process.exit(fail ? 1 : 0);
