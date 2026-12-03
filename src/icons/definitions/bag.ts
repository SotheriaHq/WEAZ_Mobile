import type { AruIconDefinition } from '../aruIconTypes';

export const bagIconDef: AruIconDefinition = {
  "id": 3,
  "name": "bag",
  "label": "Bag",
  "category": "Shopper",
  "phase": 3,
  "viewBox": "0 0 120 120",
  "gradientsUsed": [
    "s",
    "g",
    "m"
  ],
  "primitives": [
    {
      "kind": "path",
      "fill": "none",
      "stroke": "gold600",
      "strokeWidth": 7,
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "d": "M44 42V27C44 4 84 4 84 27V42"
    },
    {
      "kind": "path",
      "fill": "grad:s",
      "d": "M20 36H90L108 48L102 108L86 115L12 105Z"
    },
    {
      "kind": "path",
      "fill": [
        "grad:g",
        "grad:m",
        "grad:g",
        "grad:m"
      ],
      "d": "M20 36H90L86 115L12 105Z"
    },
    {
      "kind": "path",
      "fill": "none",
      "stroke": "grad:g",
      "strokeWidth": 7,
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "d": "M35 49V29C35 5 75 5 75 29V49"
    },
    {
      "kind": "rect",
      "fill": "grad:g",
      "x": 29,
      "y": 43,
      "width": 12,
      "height": 15,
      "rx": 3
    },
    {
      "kind": "rect",
      "fill": "grad:g",
      "x": 69,
      "y": 43,
      "width": 12,
      "height": 15,
      "rx": 3
    },
    {
      "kind": "rect",
      "fill": "grad:g",
      "x": 44,
      "y": 69,
      "width": 20,
      "height": 16,
      "rx": 4
    },
    {
      "kind": "path",
      "fill": "none",
      "stroke": "bronze800",
      "strokeWidth": 2,
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "d": "M50 76H58"
    }
  ]
};
