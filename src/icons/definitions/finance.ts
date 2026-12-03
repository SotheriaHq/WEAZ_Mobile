import type { AruIconDefinition } from '../aruIconTypes';

export const financeIconDef: AruIconDefinition = {
  "id": 21,
  "name": "finance",
  "label": "Finance",
  "category": "Studio",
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
      "transform": "rotate(-8 60 60)",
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
      "kind": "circle",
      "fill": "goldDeep",
      "cx": 91,
      "cy": 92,
      "r": 23
    },
    {
      "kind": "circle",
      "fill": "grad:g",
      "cx": 88,
      "cy": 88,
      "r": 23
    },
    {
      "kind": "circle",
      "fill": "none",
      "stroke": "champagne",
      "strokeWidth": 2,
      "cx": 88,
      "cy": 88,
      "r": 17
    },
    {
      "kind": "g",
      "transform": "translate(81.56 79.26) scale(0.5)",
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
    }
  ]
};
