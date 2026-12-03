import type { AruIconDefinition } from '../aruIconTypes';

export const inboxIconDef: AruIconDefinition = {
  "id": 5,
  "name": "inbox",
  "label": "Inbox",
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
      "transform": "rotate(-9 60 60)",
      "children": [
        {
          "kind": "rect",
          "fill": "grad:s",
          "x": 8,
          "y": 28,
          "width": 106,
          "height": 77,
          "rx": 11
        },
        {
          "kind": "rect",
          "fill": "grad:m",
          "x": 5,
          "y": 22,
          "width": 106,
          "height": 77,
          "rx": 11
        },
        {
          "kind": "path",
          "fill": "grad:s",
          "d": "M7 94L58 52L109 94"
        },
        {
          "kind": "path",
          "fill": "grad:m",
          "d": "M5 28L58 69L111 28Q109 22 100 22H16Q7 22 5 28Z"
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
          "strokeWidth": 2,
          "strokeLinecap": "round",
          "strokeLinejoin": "round",
          "d": "M8 29L58 68L108 29"
        },
        {
          "kind": "circle",
          "fill": "grad:g",
          "cx": 58,
          "cy": 69,
          "r": 12
        }
      ]
    }
  ]
};
