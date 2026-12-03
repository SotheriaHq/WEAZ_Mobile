import type { AruIconDefinition } from '../aruIconTypes';

export const heldFundsIconDef: AruIconDefinition = {
  "id": 24,
  "name": "held-funds",
  "label": "Held funds",
  "category": "Finance",
  "phase": 3,
  "viewBox": "0 0 120 120",
  "gradientsUsed": [
    "steel",
    "s",
    "m",
    "g"
  ],
  "primitives": [
    {
      "kind": "path",
      "fill": "none",
      "stroke": "slate600",
      "strokeWidth": 15,
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "d": "M36 74V38A24 24 0 0 1 84 38V74"
    },
    {
      "kind": "path",
      "fill": "none",
      "stroke": "grad:steel",
      "strokeWidth": 11,
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "d": "M36 74V38A24 24 0 0 1 84 38V74"
    },
    {
      "kind": "rect",
      "fill": "grad:s",
      "x": 20,
      "y": 72,
      "width": 92,
      "height": 44,
      "rx": 12
    },
    {
      "kind": "rect",
      "fill": "grad:m",
      "x": 15,
      "y": 67,
      "width": 92,
      "height": 44,
      "rx": 12
    },
    {
      "kind": "rect",
      "fill": "none",
      "stroke": [
        "slate100",
        "purple400",
        "slate100",
        "purple300"
      ],
      "opacity": 0.6,
      "x": 22,
      "y": 73,
      "width": 78,
      "height": 32,
      "rx": 7
    },
    {
      "kind": "circle",
      "fill": "grad:g",
      "cx": 61,
      "cy": 83,
      "r": 7
    },
    {
      "kind": "path",
      "fill": "grad:g",
      "d": "M58 85H64L67 101H55Z"
    }
  ]
};
