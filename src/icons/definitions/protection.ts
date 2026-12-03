import type { AruIconDefinition } from '../aruIconTypes';

export const protectionIconDef: AruIconDefinition = {
  "id": 31,
  "name": "protection",
  "label": "Protection",
  "category": "Finance",
  "phase": 3,
  "viewBox": "0 0 120 120",
  "gradientsUsed": [
    "s",
    "m",
    "g"
  ],
  "primitives": [
    {
      "kind": "path",
      "fill": "grad:s",
      "d": "M60 8Q84 23 110 24V63Q105 98 60 115Q15 98 10 63V24Q36 23 60 8Z"
    },
    {
      "kind": "path",
      "fill": "grad:m",
      "d": "M60 5Q84 20 107 21V60Q102 94 60 111Q18 94 13 60V21Q36 20 60 5Z"
    },
    {
      "kind": "path",
      "fill": "none",
      "stroke": "grad:g",
      "strokeWidth": 10,
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "d": "M39 57L54 73L82 40"
    }
  ]
};
