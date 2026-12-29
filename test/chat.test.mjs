import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { lireMessages } from "../dist/_worker.js";

const u = (content) => ({ role: "user", content });
const a = (content) => ({ role: "assistant", content });
let recu, ip = 0;
const ia = (resultat) => ({ AI: { run: async (_, p) => { recu = p; if (resultat instanceof Error) throw resultat; return resultat; } } });
const texte = (content) => ({ choices: [{ message: { content } }] });
const appeler = (corps, env = ia(texte("ok")), adresse = String(ip++), method = "POST") =>
  worker.fetch(new Request("http://x/api/chat", {
    method, headers: { "CF-Connecting-IP": adresse },
    body: method === "POST" ? (typeof corps === "string" ? corps : JSON.stringify(corps)) : undefined,
  }), env);

test("transmet les instructions et renvoie le texte", async () => {
  const res = await appeler({ messages: [u("C'est combien ?")] }, ia(texte(" 15 000 FCFA ")));
  assert.deepEqual(await res.json(), { reponse: "15 000 FCFA" });
  assert.equal(recu.messages[0].role, "system");
  assert.match(recu.messages[0].content, /Prix : 15 000 FCFA/);
  assert.deepEqual(recu.messages.slice(1), [u("C'est combien ?")]);
});

test("pannes de l'IA", async () => {
  const m = { messages: [u("x")] };
  assert.equal((await appeler(m, ia(new Error("panne")))).status, 502);
  assert.equal((await appeler(m, ia(texte("")))).status, 502);
  assert.equal((await appeler(m, ia(new Error("4006: you have used up your daily free allocation")))).status, 503);
});

test("entrées invalides refusées", async () => {
  for (const c of ["pas du json", {}, { messages: [] }, { messages: [a("x")] }, { messages: [{ role: "system", content: "x" }] },
    { messages: [u("x".repeat(1001))] }, { messages: [u(5)] }, { messages: [null] }]) {
    assert.equal((await appeler(c)).status, 400);
  }
  assert.equal((await appeler(null, ia(), "g", "GET")).status, 405);
});

test("limite par visiteur", async () => {
  const codes = [];
  for (let i = 0; i < 40; i++) codes.push((await appeler({ messages: [u("x")] }, undefined, "rapide")).status);
  assert.ok(codes.includes(429));
  assert.equal((await appeler({ messages: [u("x")] })).status, 200);
});

test("longue conversation : commence par le visiteur", () => {
  const long = Array.from({ length: 60 }, (_, i) => (i % 2 ? a("r") : u("q"))).concat(u("fin"));
  const m = lireMessages({ messages: long.slice(1) });
  assert.equal(m[0].role, "user");
  assert.equal(m.at(-1).content, "fin");
  assert.ok(m.length <= 21);
});

test("les autres adresses servent la page", async () => {
  const env = { ASSETS: { fetch: async () => new Response("page") } };
  assert.equal(await (await worker.fetch(new Request("http://x/"), env)).text(), "page");
});
