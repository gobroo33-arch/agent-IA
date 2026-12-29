const ACCUEIL = "Bonjour ! Je réponds à vos questions sur la formation « Vends tes produits digitaux ». Que voulez-vous savoir ?";
const SUGGESTIONS = ["C'est combien ?", "Je suis débutant, c'est pour moi ?", "Ça dure combien de temps ?"];
const CLE = "conversation";

const $ = (id) => document.getElementById(id);
const fil = $("fil"), champ = $("message"), bouton = $("envoyer"), suggestions = $("suggestions");

let messages = [];
let occupe = false;
try { messages = JSON.parse(sessionStorage.getItem(CLE)) || []; } catch { /* stockage indisponible */ }

function sauver() {
  try { sessionStorage.setItem(CLE, JSON.stringify(messages)); } catch { /* idem */ }
}

// Affiche du texte brut ; seules les adresses https deviennent des liens.
function ecrire(element, texte) {
  for (const morceau of texte.split(/(https:\/\/[^\s<>"«»]*[^\s<>"«».,;:!?)\]*])/)) {
    if (morceau.startsWith("https://")) {
      const lien = document.createElement("a");
      lien.href = morceau;
      lien.target = "_blank";
      lien.rel = "noopener";
      lien.textContent = morceau;
      element.append(lien);
    } else {
      element.append(morceau);
    }
  }
}

function ajouter(classe, texte) {
  const div = document.createElement("div");
  div.className = classe;
  ecrire(div, texte);
  fil.append(div);
  fil.scrollTop = fil.scrollHeight;
  return div;
}

async function demander() {
  occupe = bouton.disabled = true;
  const attente = ajouter("bulle assistant attente", "Écrit une réponse…");
  let probleme;
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages: messages.slice(-21) }),
      signal: AbortSignal.timeout(60_000),
    });
    const corps = await res.json().catch(() => ({}));
    if (res.ok && corps.reponse) {
      messages.push({ role: "assistant", content: corps.reponse });
      sauver();
    } else {
      probleme = corps.erreur || (res.status === 429
        ? "Vous écrivez très vite. Réessayez dans une minute."
        : "L'assistant est indisponible pour le moment.");
    }
  } catch {
    probleme = "La connexion a échoué. Vérifiez votre réseau.";
  }
  attente.remove();
  if (probleme) proposerReprise(probleme);
  else ajouter("bulle assistant", messages.at(-1).content);
  occupe = bouton.disabled = false;
}

function proposerReprise(texte) {
  const ligne = ajouter("erreur", texte);
  const reessayer = document.createElement("button");
  reessayer.type = "button";
  reessayer.textContent = "Réessayer";
  reessayer.onclick = () => { if (!occupe) { ligne.remove(); demander(); } };
  ligne.append(reessayer);
  fil.scrollTop = fil.scrollHeight;
}

function envoyer(texte) {
  texte = texte.trim();
  if (!texte || occupe) return false;
  suggestions.replaceChildren();
  fil.querySelectorAll(".erreur").forEach((e) => e.remove());
  messages.push({ role: "user", content: texte });
  sauver();
  ajouter("bulle user", texte);
  demander();
  return true;
}

function ajusterHauteur() {
  champ.style.height = "auto";
  champ.style.height = champ.scrollHeight + 2 + "px";
}

$("formulaire").addEventListener("submit", (e) => {
  e.preventDefault();
  if (envoyer(champ.value)) { champ.value = ""; ajusterHauteur(); }
});
champ.addEventListener("input", ajusterHauteur);
champ.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("formulaire").requestSubmit(); }
});

ajouter("bulle assistant", ACCUEIL);
for (const m of messages) ajouter(`bulle ${m.role}`, m.content);
if (messages.at(-1)?.role === "user") proposerReprise("Votre dernier message n'a pas reçu de réponse.");
if (!messages.length) {
  for (const texte of SUGGESTIONS) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = texte;
    b.onclick = () => envoyer(texte);
    suggestions.append(b);
  }
}
