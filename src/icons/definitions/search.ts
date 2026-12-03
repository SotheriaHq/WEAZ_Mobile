import type { AruIconDefinition } from '../aruIconTypes';

export const searchIconDef: AruIconDefinition = {
  "id": 7,
  "name": "search",
  "label": "Search",
  "category": "Utilities",
  "phase": 3,
  "viewBox": "0 0 120 120",
  "gradientsUsed": [
    "s",
    "g",
    "m",
    "b"
  ],
  "primitives": [
    {
      "kind": "path",
      "fill": "none",
      "stroke": "grad:s",
      "strokeWidth": 22,
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "d": "M77 77L107 107"
    },
    {
      "kind": "path",
      "fill": "none",
      "stroke": "grad:g",
      "strokeWidth": 15,
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "d": "M77 75L105 103"
    },
    {
      "kind": "circle",
      "fill": "grad:s",
      "cx": 48,
      "cy": 47,
      "r": 38
    },
    {
      "kind": "circle",
      "fill": "grad:m",
      "cx": 45,
      "cy": 44,
      "r": 37
    },
    {
      "kind": "circle",
      "fill": "grad:b",
      "cx": 45,
      "cy": 44,
      "r": 27
    },
    {
      "kind": "ellipse",
      "fill": "white53",
      "cx": 36,
      "cy": 33,
      "rx": 14,
      "ry": 8
    }
  ]
};
