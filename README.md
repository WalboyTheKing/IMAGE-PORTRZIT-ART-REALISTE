# AI Image Studio

Application web full-stack (React 19, TypeScript, Vite, Tailwind v4, Express, ComfyUI) spécialisée dans la transformation autonome et fidèle de photographies réelles en **portraits numériques africains semi-réalistes**.

> **Principe fondamental** : la personne ne change pas (même visage, même coiffure, mêmes vêtements, même cadrage et même nombre de personnes). Seule l’apparence photographique devient une illustration numérique lissée et lumineuse.

---

## 1. Architecture modulaire du moteur IA

L’intelligence de décision est centralisée côté serveur afin de garder une interface utilisateur simple (1 clic) :

### Analyse & Décision (`server/ai/`)
- `imageAnalyzer.ts`, `personDetection.ts`, `hairstyleAnalyzer.ts`, `clothingAnalyzer.ts`, `compositionAnalyzer.ts` : analysent la photo importée (nombre de personnes, coiffure réelle sans inventer de tresses, vêtements, cadrage, proportions exactes et orientation EXIF JPEG).
- `faceIdentityEngine.ts` : choisit la stratégie d’identité compatible avec l’architecture détectée (`IP-Adapter FaceID Plus V2 SDXL`, `IP-Adapter Plus`, ou `img2img` conservateur).
- `workflowSelector.ts` : sélectionne automatiquement le workflow optimal entre :
  - **Workflow A (`portrait_individual_sdxl`)** : portrait individuel fidèle (`SDXL` + `FaceID Plus V2` + `ControlNet Canny` + LoRA artistique optionnel, `768×1024` proportionnel, `28 steps`, `CFG 5.0`, `dpmpp_2m_sde / karras`, `denoise 0.28`).
  - **Workflow B (`couple_family_sdxl`)** : couple / famille (`ControlNet Canny` renforcé à `0.55`, `denoise ≤ 0.26`, pas de fusion FaceID mono-visage).
  - **Workflow C (`full_body_sdxl`)** : personnage en pied (`ControlNet OpenPose` ou `Canny` pour la posture complète).
  - **Workflow CPU (`cpu_fallback_sd15`)** : repli léger sur PC local sans GPU NVIDIA (`SD 1.5`, `384×512` proportionnel, `16 steps`, `denoise 0.25`).
- `promptEngine.ts` : construit automatiquement les prompts positifs/négatifs en verrouillant les détails observés (ex. interdiction d’ajouter des tresses si la personne a les cheveux courts).
- `qualityEvaluator.ts` : compare la photo source et l’image générée (via Gemini Vision si disponible, sinon contrôle structurel) et peut déclencher au maximum 1 nouvelle tentative automatique avec denoise réduit en cas de dérive détectée.

### Construction dynamique des graphes (`server/workflows/` & `server/services/`)
- `modelRegistry.ts` : inspecte `/object_info` en direct pour séparer proprement `SDXL` et `SD 1.5` et vérifier les nœuds réellement installés avant toute exécution.
- `sharedGraphBuilder.ts` : câble les nœuds `FaceID`, `IP-Adapter`, `ControlNet`, `LoRA` et `ImageScale (crop: disabled)` en vérifiant les champs réels de chaque nœud.
- `generationOrchestrator.ts` & `generationQueue.ts` : orchestrent l’analyse, l’exécution avec file d’attente, le contrôle qualité et la sauvegarde dans `./storage/`.

---

## 2. Expérience utilisateur simplifiée

1. **Importer votre photo** (portrait, couple, famille ou en pied).
2. **Choisir le style artistique** (*Peinture Africaine Semi-Réaliste* par défaut, ou l’un des 15+ styles).
3. **Description facultative** (laissez vide pour préserver exactement la photo d’origine).
4. **Transformer ma photo** → Comparaison Avant/Après et téléchargement.

---

## 3. Double connexion GPU (Colab T4) + CPU local

Dans **Paramètres** :
- **Serveur GPU distant (Colab T4)** via tunnel `cloudflared` ;
- **Serveur CPU local** (`http://127.0.0.1:8188`) en repli automatique ;
- **Audit temps réel** des modèles détectés (`SDXL`, `FaceID Plus V2`, `InsightFace`, `ControlNet Canny SDXL`, `OpenPose`, `LoRAs`) et script Colab T4 prêt à copier pour installer la pile SDXL de référence.

---

## 4. Commandes

- `npm install` : installe les dépendances.
- `npm run dev` : démarre Express + Vite sur le port `3000`.
- `npm run build` : compile le frontend dans `dist/`.
- `npm start` : lance le serveur en production (`node server.ts`).
- `npm run lint` : vérifie le typage TypeScript (`tsc --noEmit`).
- `npm run test` : exécute les tests automatisés (`tsx --test tests/*.test.ts`).
