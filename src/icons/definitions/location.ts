import type { AruIconDefinition } from '../aruIconTypes';

export const locationIconDef: AruIconDefinition = {
  "id": 32,
  "name": "location",
  "label": "Location",
  "category": "Finance",
  "phase": 3,
  "viewBox": "0 0 120 120",
  "gradientsUsed": [
    "r",
    "i",
    "b"
  ],
  "primitives": [
    {
      "kind": "path",
      "fill": "red800",
      "d": "M62 113C50 94 16 65 16 39C16 -4 106 -4 106 39C106 65 74 94 62 113Z"
    },
    {
      "kind": "path",
      "fill": "grad:r",
      "d": "M58 107C46 88 12 59 12 34C12 -9 102 -9 102 34C102 60 70 88 58 107Z"
    },
    {
      "kind": "circle",
      "fill": "red900",
      "cx": 57,
      "cy": 34,
      "r": 23
    },
    {
      "kind": "circle",
      "fill": [
        "grad:i",
        "grad:b",
        "grad:i",
        "grad:b"
      ],
      "cx": 57,
      "cy": 33,
      "r": 18
    },
    {
      "kind": "circle",
      "fill": [
        "slate50",
        "purplePrimary",
        "slate50",
        "purplePrimary"
      ],
      "cx": 57,
      "cy": 33,
      "r": 9
    },
    {
      "kind": "path",
      "fill": "none",
      "stroke": "white",
      "strokeWidth": 4,
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "d": "M25 25Q30 7 49 7"
    }
  ]
};
