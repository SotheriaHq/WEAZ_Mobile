import type { AruIconDefinition } from '../aruIconTypes';

export const meIconDef: AruIconDefinition = {
  "id": 6,
  "name": "me",
  "label": "Me",
  "category": "Shopper",
  "phase": 3,
  "viewBox": "0 0 120 120",
  "gradientsUsed": [
    "s",
    "m",
    "g"
  ],
  "primitives": [
    {
      "kind": "g",
      "transform": "translate(13 2) scale(1.15)",
      "children": [
        {
          "kind": "path",
          "fill": "grad:s",
          "d": "M8 99Q8 66 39 60Q71 66 73 99Q40 116 8 99Z"
        },
        {
          "kind": "path",
          "fill": "grad:m",
          "d": "M8 94Q8 62 39 58Q71 62 73 94Q40 110 8 94Z"
        },
        {
          "kind": "ellipse",
          "fill": "grad:m",
          "cx": 40,
          "cy": 35,
          "rx": 25,
          "ry": 27
        },
        {
          "kind": "ellipse",
          "fill": "white27",
          "cx": 32,
          "cy": 23,
          "rx": 10,
          "ry": 6
        },
        {
          "kind": "path",
          "fill": "none",
          "stroke": "grad:g",
          "strokeWidth": 3,
          "strokeLinecap": "round",
          "strokeLinejoin": "round",
          "d": "M26 64Q40 74 55 64"
        }
      ]
    }
  ]
};
