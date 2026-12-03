import type { AruIconDefinition } from '../aruIconTypes';

export const marketIconDef: AruIconDefinition = {
  "id": 2,
  "name": "market",
  "label": "Market",
  "category": "Shopper",
  "phase": 3,
  "viewBox": "0 0 120 120",
  "gradientsUsed": [
    "s",
    "m",
    "b",
    "g"
  ],
  "primitives": [
    {
      "kind": "path",
      "fill": "grad:s",
      "d": "M13 37L91 37L108 48V101L91 112H13Z"
    },
    {
      "kind": "rect",
      "fill": "grad:m",
      "x": 10,
      "y": 35,
      "width": 83,
      "height": 70,
      "rx": 5
    },
    {
      "kind": "rect",
      "fill": "grad:b",
      "x": 20,
      "y": 63,
      "width": 31,
      "height": 25,
      "rx": 3
    },
    {
      "kind": "rect",
      "fill": "grad:s",
      "x": 61,
      "y": 60,
      "width": 22,
      "height": 44,
      "rx": 3
    },
    {
      "kind": "path",
      "fill": "grad:m",
      "d": "M9 35L23 14H87L103 35V49H9Z"
    },
    {
      "kind": "path",
      "fill": "grad:g",
      "d": "M23 14h11l12 21v14h-14V35Z"
    },
    {
      "kind": "path",
      "fill": "grad:g",
      "d": "M45 14h11l12 21v14h-14V35Z"
    },
    {
      "kind": "path",
      "fill": "grad:g",
      "d": "M67 14h11l12 21v14h-14V35Z"
    },
    {
      "kind": "rect",
      "fill": "grad:s",
      "x": 5,
      "y": 103,
      "width": 104,
      "height": 9,
      "rx": 3
    },
    {
      "kind": "circle",
      "fill": "grad:g",
      "cx": 77,
      "cy": 82,
      "r": 2.5
    },
    {
      "kind": "path",
      "fill": "none",
      "stroke": "slate200",
      "strokeWidth": 2,
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "d": "M24 66H46M24 66V84"
    }
  ]
};
