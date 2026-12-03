import type { AruIconDefinition } from '../aruIconTypes';

export const frozenFundsIconDef: AruIconDefinition = {
  "id": 28,
  "name": "frozen-funds",
  "label": "Frozen funds",
  "category": "Finance",
  "phase": 3,
  "viewBox": "0 0 120 120",
  "gradientsUsed": [
    "g",
    "i"
  ],
  "primitives": [
    {
      "kind": "circle",
      "fill": "goldDeep",
      "cx": 60,
      "cy": 60,
      "r": 46
    },
    {
      "kind": "circle",
      "fill": "grad:g",
      "cx": 57,
      "cy": 56,
      "r": 46
    },
    {
      "kind": "circle",
      "fill": "none",
      "stroke": "champagne",
      "strokeWidth": 2,
      "cx": 57,
      "cy": 56,
      "r": 40
    },
    {
      "kind": "g",
      "transform": "translate(44.12 38.519999999999996) scale(1.0)",
      "children": [
        {
          "kind": "path",
          "fill": "none",
          "stroke": "bronze750",
          "strokeWidth": 4,
          "strokeLinecap": "round",
          "strokeLinejoin": "round",
          "d": "M0 36V0L24 36V0M-5 13H29M-5 23H29"
        }
      ]
    },
    {
      "kind": "path",
      "fill": "grad:i",
      "d": "M16 31Q24 5 55 7Q91 5 101 35L96 63L86 43L77 81L65 38L55 58L45 33L34 70L26 37L19 49Z"
    },
    {
      "kind": "path",
      "fill": "none",
      "stroke": "white",
      "strokeWidth": 3,
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "d": "M25 22Q54 5 85 22M34 34V53M77 35V62"
    }
  ]
};
