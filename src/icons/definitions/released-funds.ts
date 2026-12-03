import type { AruIconDefinition } from '../aruIconTypes';

export const releasedFundsIconDef: AruIconDefinition = {
  "id": 23,
  "name": "released-funds",
  "label": "Released funds",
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
      "d": "M36 42V28A24 24 0 0 1 84 28V74"
    },
    {
      "kind": "path",
      "fill": "none",
      "stroke": "grad:steel",
      "strokeWidth": 11,
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "d": "M36 42V28A24 24 0 0 1 84 28V74"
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
      "kind": "ellipse",
      "fill": "purpleShadow",
      "cx": 36,
      "cy": 68,
      "rx": 6,
      "ry": 2.5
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
