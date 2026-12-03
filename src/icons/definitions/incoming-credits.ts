import type { AruIconDefinition } from '../aruIconTypes';

export const incomingCreditsIconDef: AruIconDefinition = {
  "id": 27,
  "name": "incoming-credits",
  "label": "Incoming credits",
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
      "kind": "g",
      "transform": "translate(0 15) rotate(-10 60 60)",
      "children": [
        {
          "kind": "rect",
          "fill": "grad:s",
          "x": 8,
          "y": 24,
          "width": 100,
          "height": 76,
          "rx": 13
        },
        {
          "kind": "rect",
          "fill": "grad:m",
          "x": 5,
          "y": 18,
          "width": 100,
          "height": 76,
          "rx": 13
        },
        {
          "kind": "rect",
          "fill": [
            "slate600",
            "purpleDeep",
            "slate600",
            "purpleDeep"
          ],
          "x": 10,
          "y": 31,
          "width": 90,
          "height": 13,
          "rx": 1
        },
        {
          "kind": "rect",
          "fill": "grad:g",
          "x": 16,
          "y": 53,
          "width": 24,
          "height": 19,
          "rx": 4
        },
        {
          "kind": "path",
          "fill": "none",
          "stroke": "gold600",
          "strokeWidth": 1.5,
          "strokeLinecap": "round",
          "strokeLinejoin": "round",
          "d": "M24 53V72M32 53V72M16 62H40"
        },
        {
          "kind": "path",
          "fill": "none",
          "stroke": [
            "slate100",
            "purple400",
            "slate100",
            "purple300"
          ],
          "strokeWidth": 3,
          "strokeLinecap": "round",
          "strokeLinejoin": "round",
          "d": "M16 82H48"
        }
      ]
    },
    {
      "kind": "path",
      "fill": "grad:g",
      "d": "M80 5H98V36H114L89 64L64 36H80Z"
    }
  ]
};
