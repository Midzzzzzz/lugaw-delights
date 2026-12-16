// Customer page analytics: visits are saved by the server itself (POST ?r=visit), only the owner reads
// them, and no page can write or change them; the server's city lookups are closed to everyone.
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { doc, getDoc, getDocs, setDoc, collection, serverTimestamp } from "firebase/firestore";

const env = await initializeTestEnvironment({ projectId: "demo-lugaw",
  firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8"), host: "127.0.0.1", port: 8080 } });
await env.clearFirestore();
let pass = 0, fail = 0;
const t = async (n, f) => { try { await f(); pass++; console.log("  ok  ", n); } catch (e) { fail++; console.log("  FAIL", n, e?.message || e); } };
const as = (u, p = "password") => env.authenticatedContext(u, { firebase: { sign_in_provider: p } }).firestore();
await env.withSecurityRulesDisabled(async c => {
  await setDoc(doc(c.firestore(), "admins/owner"), { name: "Owner" });
  await setDoc(doc(c.firestore(), "sellers/s1"), { name: "S", phone: "09170000001", email: "", status: "approved" });
  await setDoc(doc(c.firestore(), "visits/v1"), { kind: "visit", vid: "abcdefgh12", src: "Facebook", dev: "phone", city: "Los Baños" });
  await setDoc(doc(c.firestore(), "ipcity/x"), { city: "Los Baños", region: "Calabarzon", country: "Philippines" });
});
const v = { kind: "visit", vid: "abcdefgh12", src: "Facebook", dev: "phone", at: serverTimestamp() };
await t("owner reads the visits", () => assertSucceeds(getDocs(collection(as("owner"), "visits"))));
await t("seller can't read the visits", () => assertFails(getDoc(doc(as("s1"), "visits/v1"))));
await t("customer can't read the visits", () => assertFails(getDoc(doc(as("c", "anonymous"), "visits/v1"))));
await t("customer page can't write a visit itself", () => assertFails(setDoc(doc(as("c", "anonymous"), "visits/v2"), v)));
await t("even the owner can't write one", () => assertFails(setDoc(doc(as("owner"), "visits/v3"), v)));
await t("nobody reads the city lookups", () => assertFails(getDoc(doc(as("owner"), "ipcity/x"))));
await t("nobody writes the city lookups", () => assertFails(setDoc(doc(as("c", "anonymous"), "ipcity/y"), { city: "X" })));

// the server's own route: saves a visit (and refuses bad ones)
const api = (body) => fetch("http://127.0.0.1:8095/api/index.php?r=visit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(r => r.json());
await t("the visit route saves a visit", async () => { const r = await api({ kind: "visit", vid: "testvisitor01", src: "Google", dev: "computer" }); if (r.ok !== true) throw new Error(JSON.stringify(r)); });
await t("the visit route saves a cart", async () => { const r = await api({ kind: "cart", vid: "testvisitor01", src: "Google", dev: "computer" }); if (r.ok !== true) throw new Error(JSON.stringify(r)); });
await t("bad kind refused", async () => { const r = await api({ kind: "order", vid: "testvisitor01" }); if (!r.error) throw new Error("accepted"); });
await t("bad visitor id refused", async () => { const r = await api({ kind: "visit", vid: "x" }); if (!r.error) throw new Error("accepted"); });
await t("the saved visits are there for the owner", async () => {
  const s = await getDocs(collection(as("owner"), "visits"));
  const mine = s.docs.map(d => d.data()).filter(d => d.vid === "testvisitor01");
  if (mine.length !== 2 || !mine.some(d => d.kind === "cart") || mine[0].src !== "Google" || mine[0].dev !== "computer") throw new Error(JSON.stringify(mine));
});
console.log(`\n${pass} passed, ${fail} failed`);
await env.cleanup(); process.exit(fail ? 1 : 0);
