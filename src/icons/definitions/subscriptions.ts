import type { AruIconDefinition } from '../aruIconTypes';

export const subscriptionsIconDef: AruIconDefinition = {
  "id": 22,
  "name": "subscriptions",
  "label": "Subscriptions",
  "category": "Studio",
  "phase": 3,
  "viewBox": "0 0 120 120",
  "gradientsUsed": [
    "b",
    "s",
    "m",
    "g"
  ],
  "primitives": [
    {
      "kind": "g",
      "transform": "rotate(9 60 60)",
      "children": [
        {
          "kind": "rect",
          "fill": "grad:b",
          "x": 25,
          "y": 9,
          "width": 84,
          "height": 65,
          "rx": 10
        }
      ]
    },
    {
      "kind": "g",
      "transform": "rotate(-10 60 60)",
      "children": [
        {
          "kind": "rect",
          "fill": "grad:s",
          "x": 14,
          "y": 27,
          "width": 91,
          "height": 73,
          "rx": 12
        },
        {
          "kind": "rect",
          "fill": "grad:m",
          "x": 10,
          "y": 23,
          "width": 91,
          "height": 73,
          "rx": 12
        },
        {
          "kind": "polygon",
          "fill": "grad:g",
          "points": "56.0,34.0 63.182735783014024,50.11381232873814 80.727469423674,51.96555814625137 67.62191062912677,63.77618767126186 71.2824165596043,81.03444185374863 56.0,72.22 40.7175834403957,81.03444185374863 44.37808937087323,63.77618767126186 31.272530576326005,51.96555814625137 48.817264216985976,50.11381232873814"
        }
      ]
    }
  ]
};
