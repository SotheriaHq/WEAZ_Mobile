import type { AruIconDefinition } from '../aruIconTypes';

export const igweIconDef: AruIconDefinition = {
  "id": 40,
  "name": "igwe",
  "label": "Igwe",
  "category": "Membership",
  "phase": 5,
  "viewBox": "0 0 120 120",
  "gradientsUsed": [
    "steel",
    "g",
    "m"
  ],
  "primitives": [
    {
      "kind": "ellipse",
      "fill": "goldDeep",
      "cx": 60,
      "cy": 91,
      "rx": 43,
      "ry": 15
    },
    {
      "kind": "path",
      "fill": [
        "grad:steel",
        "grad:g",
        "grad:steel",
        "grad:g"
      ],
      "d": "M15 30L37 50L60 16L83 50L105 30L96 88Q60 104 24 88Z"
    },
    {
      "kind": "path",
      "fill": "grad:g",
      "d": "M24 78Q60 92 96 78V91Q60 107 24 91Z"
    },
    {
      "kind": "circle",
      "fill": "grad:g",
      "cx": 15,
      "cy": 28,
      "r": 6.5
    },
    {
      "kind": "circle",
      "fill": "grad:g",
      "cx": 60,
      "cy": 14,
      "r": 6.5
    },
    {
      "kind": "circle",
      "fill": "grad:g",
      "cx": 105,
      "cy": 28,
      "r": 6.5
    },
    {
      "kind": "path",
      "fill": "grad:m",
      "d": "M60 48L72 62L60 77L48 62Z"
    }
  ]
};
