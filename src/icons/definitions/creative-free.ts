import type { AruIconDefinition } from '../aruIconTypes';

export const creativeFreeIconDef: AruIconDefinition = {
  "id": 37,
  "name": "creative-free",
  "label": "Creative Free",
  "category": "Membership",
  "phase": 5,
  "viewBox": "0 0 120 120",
  "gradientsUsed": [
    "steel"
  ],
  "primitives": [
    {
      "kind": "path",
      "fill": "none",
      "stroke": [
        "slate400",
        "purple600",
        "slate400",
        "purple600"
      ],
      "strokeWidth": 4,
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "d": "M78 21C107 2 113 39 89 51C55 68 19 45 16 80C13 108 61 111 72 88"
    },
    {
      "kind": "g",
      "transform": "rotate(38 60 60)",
      "children": [
        {
          "kind": "path",
          "fill": "grad:steel",
          "d": "M54 13Q60 3 66 13L65 78L60 112L55 78Z"
        },
        {
          "kind": "rect",
          "fill": "slate600",
          "x": 57,
          "y": 14,
          "width": 6,
          "height": 18,
          "rx": 3
        }
      ]
    }
  ]
};
