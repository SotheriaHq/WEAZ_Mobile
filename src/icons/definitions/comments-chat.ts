import type { AruIconDefinition } from '../aruIconTypes';

export const commentsChatIconDef: AruIconDefinition = {
  "id": 14,
  "name": "comments-chat",
  "label": "Comments / Chat",
  "category": "Engagement",
  "phase": 4,
  "viewBox": "0 0 120 120",
  "gradientsUsed": [
    "s",
    "m"
  ],
  "primitives": [
    {
      "kind": "path",
      "fill": "grad:s",
      "d": "M12 18H108V85H64L35 112V85H12Z"
    },
    {
      "kind": "rect",
      "fill": "grad:m",
      "x": 7,
      "y": 12,
      "width": 106,
      "height": 73,
      "rx": 24
    },
    {
      "kind": "path",
      "fill": "grad:m",
      "d": "M28 72V106L61 79Z"
    },
    {
      "kind": "circle",
      "fill": "slate50",
      "cx": 32,
      "cy": 49,
      "r": 7
    },
    {
      "kind": "circle",
      "fill": "slate50",
      "cx": 60,
      "cy": 49,
      "r": 7
    },
    {
      "kind": "circle",
      "fill": "slate50",
      "cx": 88,
      "cy": 49,
      "r": 7
    }
  ]
};
