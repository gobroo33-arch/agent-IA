const INSTRUCTIONS = "__INSTRUCTIONS__"; // remplacé par prompt-agent.md (voir build.mjs)
const MODELE = "@cf/google/gemma-4-26b-a4b-it";

const MAX_CARACTERES = 1000; // par message du visiteur
const MAX_REPONSE = 4000; // par réponse de l'agent renvoyée dans l'historique
const MAX_MESSAGES = 21; // derniers messages transmis au modèle
const MAX_PAR_MINUTE = 15; // par visiteur

const erreur = (message, status) => Response.json({ erreur: message }, { status });

/** Vérifie l'historique envoyé par le navigateur. Retourne null s'il est invalide. */
export function lireMessages(corps) {
  const recus = corps?.messages;
  if (!Array.isArray(recus) || recus.length === 0 || recus.length > 200) return null;
  const messages = [];
  for (const m of recus.slice(-MAX_MESSAGES)) {
    if (m?.role !== "user" && m?.role !== "assistant") return null;
    if (typeof m.content !== "string" || !m.content.trim()) return null;
    if (m.content.length > (m.role === "user" ? MAX_CARACTERES : MAX_REPONSE)) return null;
    messages.push({ role: m.role, content: m.content });
  }
  while (messages[0]?.role === "assistant") messages.shift();
  return messages.at(-1)?.role === "user" ? messages : null;
}

// Frein simple, propre à chaque serveur Cloudflare : il limite les abus sans les bloquer tous.
let minute = 0;
let compteurs = new Map();
function tropRapide(ip) {
  const actuelle = Math.floor(Date.now() / 60_000);
  if (actuelle !== minute) { minute = actuelle; compteurs = new Map(); }
  const n = (compteurs.get(ip) ?? 0) + 1;
  compteurs.set(ip, n);
  return n > MAX_PAR_MINUTE;
}

async function repondre(request, env) {
  if (request.method !== "POST") return erreur("Méthode non autorisée.", 405);
  if (tropRapide(request.headers.get("CF-Connecting-IP") ?? "")) {
    return erreur("Vous écrivez très vite. Réessayez dans une minute.", 429);
  }
  const messages = lireMessages(await request.json().catch(() => null));
  if (!messages) return erreur("Message invalide ou trop long.", 400);

  try {
    const r = await env.AI.run(MODELE, {
      messages: [{ role: "system", content: INSTRUCTIONS }, ...messages],
      max_tokens: 400,
      temperature: 0.3,
      chat_template_kwargs: { enable_thinking: false },
    });
    const texte = r?.choices?.[0]?.message?.content?.trim();
    if (!texte) throw new Error("réponse vide");
    return Response.json({ reponse: texte.slice(0, MAX_REPONSE) });
  } catch (e) {
    console.error("Erreur de l'IA :", e?.message);
    if (/4006|daily free allocation/i.test(e?.message ?? "")) {
      return erreur("L'assistant a atteint sa limite du jour. Il sera de retour demain.", 503);
    }
    return erreur("L'assistant est indisponible pour le moment. Réessayez dans un instant.", 502);
  }
}

export default {
  fetch(request, env) {
    return new URL(request.url).pathname === "/api/chat" ? repondre(request, env) : env.ASSETS.fetch(request);
  },
};
