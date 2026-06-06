# 📄 PDF Pagination API — Documentation Complète

**Auteur** : KONVELBO Samuel | **Version** : 2.0.0

---

> 💡 **Un mot pour les développeurs** : Cette documentation a été repensée pour être rapide et agréable à lire. Allez directement à la section qui vous intéresse !

## 📑 Table des matières

1. [Présentation & Philosophie](#1--présentation--philosophie)
2. [Démarrage rapide](#2--démarrage-rapide)
3. [Structure du projet](#3--structure-du-projet)
4. [L'algorithme expliqué pas à pas](#4--lalgorithme-expliqué-pas-à-pas)
5. [Format des données en entrée (INPUT)](#5--format-des-données-en-entrée-input)
6. [Format des données en sortie (OUTPUT)](#6--format-des-données-en-sortie-output)
7. [Tous les cas d'erreur possibles](#7--tous-les-cas-derreur-possibles)
8. [Exemples complets](#8--exemples-complets)
9. [Comment intégrer avec un moteur PDF](#9--comment-intégrer-avec-un-moteur-pdf)
10. [🔥 Guide : La Solution Ultime de Synchronisation Front-to-API](#10--guide--la-solution-ultime-de-synchronisation-front-to-api)
11. [Déploiement](#11--déploiement)

---

## 1. 🎯 Présentation & Philosophie

Cette API résout un problème précis : **comment découper proprement une liste de lignes de facture/devis en "pages" logiques AVANT de les envoyer à un moteur de rendu PDF** (Adobe PDF Services, Puppeteer, PDFKit, etc.) ?

### 🚨 Le Problème

Les moteurs PDF ne gèrent pas bien les sauts de page automatiques sur des contenus dynamiques (tableaux variables, textes longs). Conséquence : éléments coupés en deux, totaux sur une mauvaise page, espaces vides.

### 💡 La Solution

Calculer **CÔTÉ FRONTEND** la hauteur de chaque ligne, puis envoyer ces hauteurs à cette API qui décide, de façon **100% déterministe**, quels éléments vont sur quelle page. Le moteur PDF reçoit un plan parfait et n'a plus qu'à dessiner.

> 🛠️ **Principe Clé** : L'API ne fait PAS de mise en page. Elle ne connaît pas le CSS. Elle répartit simplement des éléments de hauteur connue dans des "boîtes" de hauteur fixe, sans jamais déborder.

### ✨ Nouveauté v2 — `totalsBlockHeight`

Le bloc des totaux financiers a une hauteur fixe (ou calculable) connue à l'avance. En la déclarant dans `config.totalsBlockHeight`, l'API garantit que la dernière page aura toujours assez de place pour l'afficher. Sinon, **une page vide dédiée est automatiquement ajoutée**.

---

## 2. 🚀 Démarrage rapide

### 🛠 Installation

Prérequis : _Node.js 18+_

```bash
cd PaginationAPI
npm install
npm start
```

Le serveur démarre sur : `http://localhost:3000`

### 📡 Premier appel de pagination (`POST /paginate`)

```json
{
  "config": {
    "format": "A4",
    "unit": "px",
    "totalsBlockHeight": 150
  },
  "elements": [
    { "id": "1", "calculatedHeight": 400, "data": { "label": "A" } },
    { "id": "2", "calculatedHeight": 700, "data": { "label": "B" } },
    { "id": "3", "calculatedHeight": 200, "data": { "label": "C" } }
  ]
}
```

---

## 3. 🏗 Structure du projet

- `main.js` : Serveur Express (routes et erreurs globales).
- `src/paginator.js` : **Cœur du système**. L'algorithme de calcul des pages.
- `src/validator.js` : Validation stricte des entrées.
- `src/formats.js` : Dimensions A4, A3, Letter, Legal.
- `tests/paginator.test.js` : 39 tests unitaires (Jest).

---

## 4. ⚙️ L'algorithme expliqué pas à pas

L'algorithme parcourt les éléments **une seule fois** (O(n)).

1. **Il prend le premier élément** et regarde sa hauteur.
2. **Ça rentre ?** Il l'ajoute à la page courante et met à jour l'espace occupé (`currentY`).
3. **Ça déborde ?** Il ferme la page courante et place cet élément sur une _nouvelle_ page.

### 🛑 La Vérification du bloc de Totaux (À la fin)

Une fois tous les éléments placés, on regarde l'espace restant (`remainingHeight`) sur la dernière page.

- **Espace suffisant ?** La page est fermée avec `isLastPage: true`. Le frontend y dessine ses totaux.
- **Espace insuffisant ?**
  1. La page courante est fermée avec `isLastPage: false` (articles seulement).
  2. **Une NOUVELLE PAGE VIDE est ajoutée** avec `elements: []` et `isLastPage: true`. Elle servira uniquement à afficher les totaux sans rien couper !

---

## 5. 📥 Format des données en entrée (INPUT)

L'API attend un objet JSON avec deux propriétés : `config` et `elements`.

### ⚙️ L'objet `config` (Mode Automatique recommandé)

```json
"config": {
  "format": "A4",               // "A4", "A3", "LETTER" ou "LEGAL"
  "unit": "px",                 // "px", "mm", ou "pt" (défaut: "px")
  "totalsBlockHeight": 150,     // Hauteur de votre pied de facture
  "margins": {                  // Optionnel
    "marginTop": 40,
    "marginBottom": 40,
    "headerHeight": 100,        // Hauteur de l'en-tête de la Page 1
    "headerSuiteHeight": 50,    // Hauteur de l'en-tête des pages suivantes (optionnel)
    "footerHeight": 50
  }
}
```

_Note : Vous pouvez aussi passer manuellement `"pageContentHeight": 1000` et `"suitePageContentHeight": 1100` (optionnel) au lieu de `format`._

### 📦 Le tableau `elements`

```json
"elements": [
  {
    "id": "ligne-001",
    "calculatedHeight": 120,
    "data": { "designation": "Prestation", "qty": 2, "prix": 500 }
  }
]
```

- **`calculatedHeight`** : OBLIGATOIRE. Nombre positif. La hauteur réelle de cette ligne (voir Section 10).
- **`data`** : OBLIGATOIRE. Vos données brutes. L'API ne les touche pas, elle vous les renvoie intactes.

---

## 6. 📤 Format des données en sortie (OUTPUT)

### ✅ Exemple de réponse (Succès 200)

```json
{
  "success": true,
  "totalPages": 3,
  "formatMeta": { "format": "A4", "unit": "px", ... },
  "pages": [
    {
      "pageNumber": 1,
      "elements": [{"id": "1", "data": {...}}],
      "remainingHeight": 120,
      "isLastPage": false,
      "isSuite": false
    },
    {
      "pageNumber": 2,
      "elements": [{"id": "2", "data": {...}}],
      "remainingHeight": 40,
      "isLastPage": false,
      "isSuite": true
    },
    {
      "pageNumber": 3,
      "elements": [],
      "remainingHeight": 763,
      "isLastPage": true,
      "isSuite": true
    }
  ]
}
```

> 🎯 **Nouveau champ : `isSuite`**
> Indique si la page doit utiliser l'en-tête "Suite" (plus petit). Vaut `false` pour la page 1, et `true` pour toutes les autres. L'API accorde dynamiquement plus d'espace aux pages `isSuite: true` si vous avez défini un `headerSuiteHeight` plus petit que `headerHeight`.

> 🎯 **Comment lire cette réponse ?**
> La page 2 n'avait que 40px de libre, ce qui était insuffisant pour vos totaux de 150px. L'API a donc généré la page 3 (totalement vide d'articles, `elements: []`) avec `isLastPage: true` pour vous permettre d'y dessiner vos totaux proprement !

---

## 7. ❌ Tous les cas d'erreur possibles

L'API est très stricte. Si une donnée est mauvaise, elle s'arrête immédiatement et renvoie une erreur explicite.

| Code HTTP | Code d'erreur       | Explication                                                                                               |
| :-------- | :------------------ | :-------------------------------------------------------------------------------------------------------- |
| **400**   | `INVALID_PAYLOAD`   | Ce n'est pas du JSON valide.                                                                              |
| **400**   | `INVALID_CONFIG`    | Valeur absente ou négative (ex: `totalsBlockHeight` ou `pageContentHeight` négatif).                      |
| **400**   | `INVALID_FORMAT`    | Format inconnu (utilisez A4, A3, LETTER, LEGAL).                                                          |
| **400**   | `INVALID_ELEMENTS`  | Le tableau d'éléments est vide ou n'est pas un tableau.                                                   |
| **422**   | `INVALID_ELEMENT`   | Un élément n'a pas d'`id`, de `calculatedHeight` ou de `data`.                                            |
| **422**   | `OVERSIZED_ELEMENT` | **Attention !** Un élément a une hauteur supérieure à la taille de la page entière. Il ne tiendra jamais. |

---

## 8. 💻 Comment intégrer avec un moteur PDF

Voici la logique simplifiée que votre Frontend doit appliquer :

```javascript
// 1. Récupérer les données
const lignesFacture = await fetchFacture();

// 2. Mesurer les hauteurs (Voir Section 10 pour la méthode ultime)
const elements = lignesFacture.map((ligne) => ({
  id: ligne.id,
  calculatedHeight: mesurerHauteur(ligne),
  data: ligne,
}));

// 3. Appeler l'API de Pagination
const response = await fetch("http://votre-api/paginate", {
  method: "POST",
  body: JSON.stringify({
    config: { format: "A4", unit: "px", totalsBlockHeight: 180 },
    elements,
  }),
});
const { totalPages, pages } = await response.json();

// 4. Générer le PDF bêtement (pas de calcul, juste du dessin !)
for (const page of pages) {
  const isPageVide = page.elements.length === 0 && page.isLastPage;

  if (isPageVide) {
    await pdfEngine.dessinerPageTotaux(page.remainingHeight);
  } else {
    await pdfEngine.dessinerPageNormale(page.elements, page.isLastPage);
  }
}
```

---

## 10. 🔥 Guide : La Solution Ultime de Synchronisation Front-to-API

Le problème de la pagination PDF en environnement web est toujours le même : le navigateur fait le rendu du texte, mais le serveur (ou l'API) doit anticiper ce rendu pour découper les pages.

Pour résoudre ce problème définitivement, nous avons abandonné l'estimation mathématique au profit de la **Mesure Réelle du DOM**.

### ❌ Pourquoi l'estimation mathématique échoue

Les calculs basés sur le nombre de caractères ou la taille fixe des polices sont condamnés à l'imprécision. Pourquoi ? Parce que le rendu réel du texte dépend de multiples facteurs ignorés par les formules simples : le kerning (espacement entre les lettres), la largeur exacte des conteneurs, et les propriétés CSS (`line-height`, `padding`, `border`).

### 👻 La Technique du "Conteneur Fantôme" (Ghost Container)

La solution robuste consiste à **demander au navigateur de réaliser le rendu complet du bloc avant de l'envoyer à l'API**.

- **Le principe** : Créer un conteneur rendu par React (ou JS) mais invisible pour l'utilisateur (`absolute top-[-9999px] left-[-9999px] invisible`).
- **La condition sine qua non** : Ce conteneur doit être une réplique exacte du rendu final (même largeur `794px`, mêmes classes CSS, même typographie).
- **L'intérêt** : Le moteur de rendu du navigateur calcule automatiquement les retours à la ligne, l'étirement du bloc et sa hauteur finale réelle.

### 📏 Mesure via `useRef` : Le lien vers l'API

Une fois le conteneur fantôme rendu, nous utilisons les refs React pour extraire la hauteur exacte en pixels.

```typescript
// Mesure réelle au pixel près !
const dynamicHeaderHeight =
  headerMeasureRef.current?.clientHeight || DEFAULT_HEIGHT;
const dynamicTotalsHeight =
  totalsMeasureRef.current?.clientHeight || DEFAULT_HEIGHT;
```

### 👻 L'Extension aux Articles (Items)

Le décalage lors de textes très longs a exactement la même cause fondamentale que pour l'en-tête et les totaux : l'utilisation d'une simple estimation mathématique (l'ancienne fonction `calculerHauteur`) pour déterminer la taille de chaque article.

Dès qu'une description était très longue, le retour à la ligne du navigateur ne correspondait pas du tout à l'estimation mathématique. L'API pensait que l'article prenait `50px`, alors que le navigateur le dessinait sur `100px`. D'où le chevauchement !

Pour régler cela de manière définitive, la stratégie du **"Conteneur Fantôme" (DOM Measurement)** est étendue aux articles eux-mêmes.

Voici les changements apportés :

1. **Suppression de `calculerHauteur`** : Nous ne faisons plus aucune estimation mathématique approximative.
2. **Rendu fantôme des articles** : Dans le bloc invisible en haut de page, nous dessinons désormais chaque article avec sa structure exacte (`<div className="flex items-start ...">`) et on lui assigne un `data-measure-id`.
3. **Mesure exacte dans `handleGenerate`** : Avant l'appel API, au lieu d'estimer, on va chercher l'article dans le DOM fantôme et on lit son `clientHeight` exact.

```typescript
const ghostItem = itemsMeasureContainer?.querySelector(`[data-measure-id="${item.id}"]`);
const measuredHeight = ghostItem ? ghostItem.clientHeight : 60;
```

> [!TIP]
> Ainsi, peu importe si votre description d'article est très longue ou a des sauts de ligne, la mesure envoyée à l'API sera la hauteur au pixel près telle que votre navigateur la rend (par ex: `142px`). L'API coupera alors la page au millimètre près, et **il n'y aura plus jamais de chevauchement sur la dernière ligne !**

Vous pouvez tester "Calculer la Pagination" avec un très long texte de prestation, la pagination se fera parfaitement.

### 🔗 Le Workflow de Synchronisation ("Chain of Truth")

Ce processus crée une chaîne de confiance absolue pour le rendu PDF :

1. **Rendu invisible** : Le DOM dessine les blocs avec les données réelles (texte long, notes, etc.).
2. **Mesure directe** : Le Frontend lit `clientHeight` sur les refs.
3. **Transmission** : Ces valeurs sont envoyées à l'API via le payload (`config.margins.headerHeight`, `config.totalsBlockHeight`).
4. **Pagination Déterministe** : L'API reçoit des valeurs "vraies" et peut, en toute connaissance de cause, forcer un saut de page pour protéger le bloc des totaux.

> 💡 **Conclusion pour le développeur** :
> Si vous constatez un chevauchement ou un bloc de totaux qui "flotte" mal, **ne cherchez pas à modifier la logique de l'API**. Vérifiez votre conteneur fantôme. S'il ne reflète pas parfaitement le style CSS du rendu final, la mesure sera faussée. La précision du PDF est une extension directe de la précision de votre CSS.

---

## 11. 🚀 Déploiement

- **Render.com** (Recommandé) : Branchez votre GitHub, Build Command `npm install`, Start Command `npm start`.
- **Railway.app** : Détecte automatiquement Node.js.
- **Variables d'environnement** : Vous pouvez modifier le port d'écoute avec `PORT=8080`.

---

_Happy Coding! 🎉_
