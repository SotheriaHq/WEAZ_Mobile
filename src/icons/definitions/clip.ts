import type { AruIconDefinition } from '../aruIconTypes';

export const clipIconDef: AruIconDefinition = {
  "id": 13,
  "name": "clip",
  "label": "Clip",
  "category": "Engagement",
  "phase": 4,
  "viewBox": "0 0 120 120",
  "gradientsUsed": [
    "s",
    "m"
  ],
  "primitives": [
    {
      "kind": "g",
      "transform": "rotate(28 60 60)",
      "children": [
        {
          "kind": "path",
          "fill": "none",
          "stroke": "grad:s",
          "strokeWidth": 15,
          "strokeLinecap": "round",
          "strokeLinejoin": "round",
          "d": "M72 35V83C72 105 35 105 35 83V27C35 4 87 4 87 27V85C87 119 20 119 20 85V36"
        },
        {
          "kind": "path",
          "fill": "none",
          "stroke": "grad:m",
          "strokeWidth": 12,
          "strokeLinecap": "round",
          "strokeLinejoin": "round",
          "d": "M72 35V83C72 105 35 105 35 83V27C35 4 87 4 87 27V85C87 119 20 119 20 85V36"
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
          "strokeWidth": 2.5,
          "strokeLinecap": "round",
          "strokeLinejoin": "round",
          "d": "M72 35V83C72 105 35 105 35 83V27C35 4 87 4 87 27V85C87 119 20 119 20 85V36"
        }
      ]
    }
  ]
};
