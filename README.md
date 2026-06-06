# PDF Pagination API

API Node.js déterministe pour la pagination de documents PDF. Elle découpe un tableau plat d'éléments en pages logiques en s'appuyant **exclusivement** sur une hauteur précalculée par élément — aucune logique de saut de page n'est déléguée au moteur de rendu PDF.

---

## Structure du projet

```
PaginationAPI/
├── main.js              # Serveur Express (point d'entrée)
├── src/
│   ├── paginator.js     # Algorithme de pagination (core)
│   └── validator.js     # Validation stricte des entrées
├── tests/
│   └── paginator.test.js # Tests unitaires + intégration (Jest)
└── package.json
```

---

## Installation

```bash
npm install
```

## Lancement

```bash
# Développement (avec rechargement automatique)
npm run dev

# Production
npm start
```

## Tests

```bash
npm test              # Jest + couverture de code
npm run test:watch    # Mode watch
```

---

## Endpoint principal

### `POST /paginate`

**Corps de la requête (JSON) :**

L'API supporte deux modes de configuration :
1. **Hauteur explicite** : `{"config": {"pageContentHeight": 1000}}`
2. **Format automatique** : `{"config": {"format": "A4", "unit": "px", "margins": {...}}}`

Exemple avec un format A4 et réservation pour le bloc des totaux :
```json
{
  "config": {
    "format": "A4",
    "unit": "px",
    "totalsBlockHeight": 150,
    "margins": {
      "marginTop": 40,
      "marginBottom": 40,
      "headerHeight": 100,
      "headerSuiteHeight": 50,
      "footerHeight": 50
    }
  },
  "elements": [
    {
      "id": "row-1",
      "calculatedHeight": 80,
      "isSuite": false,
      "data": {
        "designation": "Prestation de conseil",
        "qty": 2,
        "unitPrice": 500
      }
    },
    {
      "id": "row-2",
      "calculatedHeight": 120,
      "data": {
        "designation": "Développement feature X",
        "qty": 5,
        "unitPrice": 350
      }
    }
  ]
}
```

*Note : `totalsBlockHeight` est optionnel. S'il n'est pas fourni, la valeur par défaut est de `150`. Si vous souhaitez désactiver cette vérification de l'espace restant pour les totaux, fournissez explicitement la valeur `0`.*

**Réponse (200 OK) :**

```json
{
  "success": true,
  "totalPages": 1,
  "pages": [
    {
      "pageNumber": 1,
      "elements": [...],
      "remainingHeight": 800,
      "isLastPage": true
    }
  ]
}
```

---

## Codes d'erreur

| Code HTTP | Code erreur         | Cause                                                    |
|-----------|---------------------|----------------------------------------------------------|
| 400       | `INVALID_PAYLOAD`   | Corps de requête invalide (non-objet)                    |
| 400       | `INVALID_CONFIG`    | `config.pageContentHeight` manquant ou non-positif       |
| 400       | `INVALID_ELEMENTS`  | `elements` absent, non-tableau ou vide                   |
| 422       | `INVALID_ELEMENT`   | Élément malformé (`id`, `calculatedHeight`, `data`)      |
| 422       | `OVERSIZED_ELEMENT` | `calculatedHeight` d'un élément > `pageContentHeight`    |

---

## Autres endpoints

| Méthode | Route     | Description               |
|---------|-----------|---------------------------|
| GET     | `/`       | Documentation JSON de l'API|
| GET     | `/health` | Liveness probe             |

---

## Logique de l'algorithme

```
Pour chaque élément (dans l'ordre):
  SI (currentY + element.calculatedHeight) > pageContentHeight
    → Sauvegarder la page courante (avec remainingHeight, isLastPage: false)
    → Ouvrir une nouvelle page avec l'élément courant
  SINON
    → Ajouter l'élément à la page courante
    → Incrémenter currentY

Après la boucle (Vérification des totaux):
  SI espace restant < totalsBlockHeight
    → Sauvegarder la page courante (isLastPage: false)
    → Ajouter une page vide (elements: [], isLastPage: true)
  SINON
    → Sauvegarder la dernière page (isLastPage: true)
```

Le flag `isLastPage: true` indique au moteur de rendu qu'il doit y injecter le bloc des totaux financiers. Avec `totalsBlockHeight`, l'API garantit automatiquement qu'il y aura assez de place.
