import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";

let recu, statut = 200, contenu, arret;
const faux = createServer(async (req, res) => {
  let corps = "";
  for await (const c of req) corps += c;
  recu = JSON.parse(corps);
  res.writeHead(statut, { "content-type": "application/json", "x-should-retry": "false" });
  res.end(JSON.stringify(statut === 200
    ? { id: "m", type: "message", role: "assistant", model: recu.model, content: contenu, stop_reason: arret, usage: {} }
    : { type: "error", error: { type: "x", message: "x" } }));
});
await new Promise((ok) => faux.listen(0, ok));
faux.unref();
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${faux.address().port}`;
process.env.ANTHROPIC_API_KEY = "test";
process.env.NO_PROXY = "127.0.0.1";
const { default: chat, lireMessages } = await import("../netlify/functions/chat.mjs");

const u = (content) => ({ role: "user", content });
const a = (content) => ({ role: "assistant", content });
const appeler = (corps) => chat(new Request("http://x/api/chat", { method: "POST", body: typeof corps === "string" ? corps : JSON.stringify(corps) }));

test("transmet les instructions et renvoie le texte", async () => {
  statut = 200; arret = "end_turn"; contenu = [{ type: "thinking", thinking: "", signature: "s" }, { type: "text", text: "15 000 FCFA" }];
  const res = await appeler({ messages: [u("C'est combien ?")] });
  assert.deepEqual(await res.json(), { reponse: "15 000 FCFA" });
  assert.match(recu.system, /15 000 FCFA/);
  assert.deepEqual(recu.messages, [u("C'est combien ?")]);
});

test("refus du modèle : message de repli", async () => {
  statut = 200; arret = "refusal"; contenu = [];
  assert.match((await (await appeler({ messages: [u("x")] })).json()).reponse, /Je ne peux pas/);
});

test("erreurs de l'API", async () => {
  statut = 429; assert.equal((await appeler({ messages: [u("x")] })).status, 429);
  statut = 400; assert.equal((await appeler({ messages: [u("x")] })).status, 502);
});

test("entrées invalides refusées", async () => {
  for (const c of ["pas du json", {}, { messages: [] }, { messages: [a("x")] }, { messages: [{ role: "system", content: "x" }] },
    { messages: [u("x".repeat(1001))] }, { messages: [u(5)] }, { messages: [null] }]) {
    assert.equal((await appeler(c)).status, 400);
  }
});

test("longue conversation : commence par le visiteur", () => {
  const long = Array.from({ length: 60 }, (_, i) => (i % 2 ? a("r") : u("q"))).concat(u("fin"));
  const m = lireMessages({ messages: long.slice(1) });
  assert.equal(m[0].role, "user");
  assert.equal(m.at(-1).content, "fin");
  assert.ok(m.length <= 21);
});
