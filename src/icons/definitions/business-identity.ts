import type { AruIconDefinition } from '../aruIconTypes';

export const businessIdentityIconDef: AruIconDefinition = {
  "id": 30,
  "name": "business-identity",
  "label": "Business identity",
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
      "transform": "rotate(-8 60 60)",
      "children": [
        {
          "kind": "rect",
          "fill": "grad:s",
          "x": 8,
          "y": 24,
          "width": 108,
          "height": 79,
          "rx": 12
        },
        {
          "kind": "rect",
          "fill": "grad:m",
          "x": 5,
          "y": 18,
          "width": 108,
          "height": 79,
          "rx": 12
        },
        {
          "kind": "rect",
          "fill": "slate200",
          "x": 14,
          "y": 30,
          "width": 42,
          "height": 53,
          "rx": 6
        },
        {
          "kind": "circle",
          "fill": [
            "slate400",
            "purplePrimary",
            "slate400",
            "purple600"
          ],
          "cx": 35,
          "cy": 47,
          "r": 10
        },
        {
          "kind": "path",
          "fill": [
            "slate400",
            "purplePrimary",
            "slate400",
            "purple600"
          ],
          "d": "M19 77Q19 59 35 59Q51 59 51 77Z"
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
          "strokeWidth": 4,
          "strokeLinecap": "round",
          "strokeLinejoin": "round",
          "d": "M65 38H102M65 49H95M65 60H102"
        },
        {
          "kind": "rect",
          "fill": "grad:g",
          "x": 66,
          "y": 71,
          "width": 25,
          "height": 12,
          "rx": 3
        }
      ]
    }
  ]
};
