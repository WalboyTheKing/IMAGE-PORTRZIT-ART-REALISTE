# AI Image Studio

Application web full-stack de création et de transformation d’images par intelligence artificielle, conçue pour démarrer avec un **budget de 0 FCFA** grâce à **ComfyUI** (en CPU local ou sur GPU gratuit Google Colab T4).

---

## 1. Architecture des 3 profils et séparation Identité / Structure / Style

Pour éviter de déformer les traits ou d’inventer une coiffure (comme des tresses non désirées) lors de la transformation d’une photo réelle en peinture numérique semi-réaliste, le studio sépare trois responsabilités :

1. **Identité (IP-Adapter Plus / Plus Face)** : conserve l’apparence et le visage de la photo de référence.
2. **Structure (ControlNet Canny / Depth)** : verrouille la coiffure, la posture, les vêtements et la composition.
3. **Style (DreamShaper 8 / Realistic Vision + Prompt)** : applique la peinture numérique lissée et l’éclairage studio.

### Profils intégrés dans *Transformer une photo*
- **Profil A — CPU rapide (`cpu_fast`)** : `img2img` léger (`384×512`, `16 steps`, `denoise 0.25`) pour tester localement sans carte NVIDIA.
- **Profil B — Portrait fidèle (`portrait_identity`)** : `512×640` proportionnel **sans rognage (`crop: disabled`)**, `IP-Adapter` + `ControlNet Canny` + `denoise 0.35`. Si IP-Adapter/ControlNet ne sont pas installés sur le serveur connecté, le backend bascule proprement en `img2img` proportionnel.
- **Profil C — Peinture artistique (`artistic_painting`)** : `512×640` proportionnel, `IP-Adapter` + `ControlNet Depth` + `denoise 0.45` pour un rendu pictural plus poussé.

---

## 2. Double connexion CPU local + GPU distant (Colab T4)

Dans **Paramètres**, vous pouvez configurer :
- **Adresse ComfyUI GPU distant** (ex. tunnel `cloudflared` vers un notebook Google Colab T4 gratuit) ;
- **Adresse ComfyUI CPU local** (ex. `http://127.0.0.1:8188`) ;
- **Priorité de connexion** : `Auto (GPU prioritaire, sinon repli CPU local)`.

Un script prêt à copier pour installer **ComfyUI + DreamShaper 8 + `ComfyUI_IPAdapter_plus` + `IP-Adapter Plus Face` + `CLIP-ViT-H` + `control_v11p_sd15_canny`** sur Google Colab T4 (0 FCFA) est fourni directement dans l’onglet *Paramètres*.

---

## 3. Fonctionnalités principales

- **Redimensionnement proportionnel sans rognage (`crop: disabled`)** : lecture des dimensions réelles des fichiers PNG/JPEG/WEBP côté serveur pour préserver la tête, les cheveux, les pieds et les bords sur les photos de famille.
- **Contrôle de la Seed (aléatoire ou fixe)** : permet de rejouer une génération en ne modifiant qu’un seul paramètre (`denoise`, force `ControlNet` ou `IP-Adapter`).
- **Grille d’évaluation à 4 critères** (*Identité*, *Coiffure*, *Vêtements*, *Style*) enregistrée sur chaque création et consultable dans la *Galerie*.
- **Bibliothèque de 15 styles** + **Assistant de prompt optionnel** (`gemini-4-hydrogen` côté serveur si `GEMINI_API_KEY` est fournie).

---

## 4. Commandes principales

- `npm install` : installe les dépendances.
- `npm run dev` : démarre Express + Vite sur le port `3000`.
- `npm run build` : compile le frontend dans `dist/`.
- `npm start` : lance le serveur en production (`node server.ts`).
- `npm run lint` : vérifie le typage TypeScript (`tsc --noEmit`).
- `npm run test` : exécute les tests automatisés (`tsx --test tests/*.test.ts`).

---

## 5. Sécurité et confidentialité

- Vérification des *magic bytes* réels (PNG, JPEG, WEBP), limite à 10 Mo, renommage UUID et confinement strict des chemins dans `./storage/`.
- Aucune donnée n’est envoyée à un fournisseur externe payant sans activation explicite dans *Paramètres*.
