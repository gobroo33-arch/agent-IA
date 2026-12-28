import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import Anthropic from "@anthropic-ai/sdk";

const INSTRUCTIONS = readFileSync(resolve("prompt-agent.md"), "utf8");
const MODELE = process.env.CLAUDE_MODEL || "claude-opus-5-6";

const MAX_CARACTERES = 1000; // par message du visiteur
const MAX_REPONSE = 4000; // par réponse de l'agent renvoyée dans l'historique
const MAX_MESSAGES = 21; // derniers messages transmis au modèle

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
  // La conversation doit commencer et finir par le visiteur.
  while (messages[0]?.role === "assistant") messages.shift();
  return messages.at(-1)?.role === "user" ? messages : null;
}

export default async (req) => {
  const messages = lireMessages(await req.json().catch(() => null));
  if (!messages) return erreur("Message invalide ou trop long.", 400);

  try {
    // Identifiants fournis par Netlify AI Gateway (ou ANTHROPIC_API_KEY).
    const client = new Anthropic({ timeout: 25_000, maxRetries: 1 });
    const reponse = await client.messages.create({
      model: MODELE,
      max_tokens: 2000,
      output_config: { effort: "low" },
      cache_control: { type: "ephemeral" },
      system: INSTRUCTIONS,
      messages,
    });

    const texte = reponse.content
      .filter((bloc) => bloc.type === "text")
      .map((bloc) => bloc.text)
      .join("")
      .trim();

    if (reponse.stop_reason === "refusal" || !texte) {
      console.warn("Pas de réponse exploitable :", reponse.stop_reason);
      return Response.json({
        reponse: "Je ne peux pas répondre à ce message. Avez-vous une question sur la formation ?",
      });
    }
    return Response.json({ reponse: texte.slice(0, MAX_REPONSE) });
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) {
      console.error("Limite atteinte :", e.message);
      return erreur("Il y a beaucoup de demandes. Réessayez dans une minute.", 429);
    }
    if (e instanceof Anthropic.APIError) {
      console.error("Erreur de l'API :", e.status, e.message);
    } else {
      console.error("Erreur inattendue :", e);
    }
    return erreur("L'assistant est indisponible pour le moment. Réessayez dans un instant.", 502);
  }
};

export const config = {
  path: "/api/chat",
  method: "POST",
  // Protège votre budget : 15 messages par minute et par visiteur.
  rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowSize: 60, windowLimit: 15 },
};
