import React, { memo } from 'react';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';
import { useTheme } from '@/src/theme/ThemeProvider';

export type GuideBodyView = 'front' | 'side' | 'back';
type Coordinates = [number, number, number, number];
type Landmark = [number, number];
type BaseMark = { v: GuideBodyView; guide?: Coordinates[]; note?: string; pose?: 'bent' };
type GuideMark = BaseMark & (
  | { kind: 'line' | 'wrap' | 'ring'; xy: Coordinates }
  | { kind: 'path'; path: string; ends: [Landmark, Landmark] }
);
export const GUIDE_MEASUREMENT_MARKS: Record<string, GuideMark> = {
  "HEIGHT": {
    "v": "front",
    "kind": "line",
    "xy": [
      80,
      20,
      80,
      600
    ],
    "guide": [
      [
        80,
        20,
        175,
        20
      ],
      [
        80,
        600,
        170,
        600
      ]
    ]
  },
  "NECK": {
    "v": "front",
    "kind": "wrap",
    "xy": [
      184,
      94,
      216,
      94
    ]
  },
  "SHOULDER_WIDTH": {
    "v": "back",
    "kind": "line",
    "xy": [
      136,
      112,
      264,
      112
    ]
  },
  "ACROSS_FRONT": {
    "v": "front",
    "kind": "line",
    "xy": [
      150,
      148,
      250,
      148
    ]
  },
  "ACROSS_BACK": {
    "v": "back",
    "kind": "line",
    "xy": [
      149,
      146,
      251,
      146
    ]
  },
  "CHEST_BUST": {
    "v": "front",
    "kind": "wrap",
    "xy": [
      143,
      170,
      257,
      170
    ]
  },
  "HIGH_BUST": {
    "v": "front",
    "kind": "wrap",
    "xy": [
      145,
      143,
      255,
      143
    ]
  },
  "UNDERBUST": {
    "v": "front",
    "kind": "wrap",
    "xy": [
      151,
      194,
      249,
      194
    ]
  },
  "BUST_POINT_TO_BUST_POINT": {
    "v": "front",
    "kind": "line",
    "xy": [
      177,
      170,
      223,
      170
    ]
  },
  "BUST_APEX_HEIGHT": {
    "v": "front",
    "kind": "line",
    "xy": [
      177,
      105,
      177,
      170
    ]
  },
  "WAIST": {
    "v": "front",
    "kind": "wrap",
    "xy": [
      159,
      245,
      241,
      245
    ]
  },
  "STOMACH": {
    "v": "front",
    "kind": "wrap",
    "xy": [
      152,
      277,
      248,
      277
    ]
  },
  "UPPER_HIP": {
    "v": "front",
    "kind": "wrap",
    "xy": [
      145,
      295,
      255,
      295
    ]
  },
  "ARMHOLE": {
    "v": "side",
    "kind": "ring",
    "xy": [
      211,
      119,
      22,
      39
    ]
  },
  "ARMHOLE_DEPTH": {
    "v": "side",
    "kind": "line",
    "xy": [
      166,
      109,
      166,
      157
    ],
    "guide": [
      [
        166,
        109,
        211,
        109
      ],
      [
        166,
        157,
        213,
        157
      ]
    ]
  },
  "BICEP": {
    "v": "front",
    "kind": "wrap",
    "xy": [
      116,
      178,
      144,
      178
    ]
  },
  "ELBOW": {
    "v": "side",
    "kind": "wrap",
    "xy": [
      191,
      230,
      218,
      230
    ],
    "pose": "bent"
  },
  "WRIST": {
    "v": "front",
    "kind": "wrap",
    "xy": [
      101,
      298,
      118,
      298
    ]
  },
  "SLEEVE_LENGTH_LONG": {
    "v": "front",
    "kind": "path",
    "path": "M 138 112 C 121 143 116 177 111 220 Q 108 267 101 298",
    "ends": [
      [
        138,
        112
      ],
      [
        101,
        298
      ]
    ]
  },
  "SLEEVE_LENGTH_SHORT": {
    "v": "front",
    "kind": "line",
    "xy": [
      138,
      112,
      120,
      174
    ],
    "note": "Example short-sleeve hem; choose your intended length."
  },
  "SLEEVE_OPENING": {
    "v": "front",
    "kind": "wrap",
    "xy": [
      101,
      298,
      118,
      298
    ],
    "note": "Cuff position is illustrative; use the chosen sleeve hem."
  },
  "HIP_SEAT": {
    "v": "front",
    "kind": "wrap",
    "xy": [
      139,
      323,
      261,
      323
    ]
  },
  "THIGH": {
    "v": "front",
    "kind": "wrap",
    "xy": [
      145,
      370,
      195,
      370
    ]
  },
  "KNEE": {
    "v": "front",
    "kind": "wrap",
    "xy": [
      156,
      449,
      192,
      449
    ]
  },
  "CALF": {
    "v": "front",
    "kind": "wrap",
    "xy": [
      155,
      506,
      190,
      506
    ]
  },
  "ANKLE": {
    "v": "front",
    "kind": "wrap",
    "xy": [
      164,
      571,
      188,
      571
    ]
  },
  "CROTCH_RISE": {
    "v": "side",
    "kind": "path",
    "path": "M 238 245 C 251 280 244 326 225 347 Q 214 361 202 346 C 182 319 175 284 181 245",
    "ends": [
      [
        238,
        245
      ],
      [
        181,
        245
      ]
    ],
    "note": "Tape follows front waistband through legs to back waistband."
  },
  "INSEAM": {
    "v": "front",
    "kind": "path",
    "path": "M 198 346 Q 192 420 189 490 L 187 572",
    "ends": [
      [
        198,
        346
      ],
      [
        187,
        572
      ]
    ]
  },
  "OUTSEAM": {
    "v": "side",
    "kind": "path",
    "path": "M 242 245 Q 254 290 242 330 C 235 400 237 495 229 573",
    "ends": [
      [
        242,
        245
      ],
      [
        229,
        573
      ]
    ],
    "note": "Example hem at ankle; final trouser hem may differ."
  },
  "WAIST_TO_HIP": {
    "v": "side",
    "kind": "line",
    "xy": [
      278,
      245,
      278,
      323
    ],
    "guide": [
      [
        241,
        245,
        278,
        245
      ],
      [
        246,
        323,
        278,
        323
      ]
    ]
  },
  "WAIST_TO_KNEE": {
    "v": "side",
    "kind": "line",
    "xy": [
      278,
      245,
      278,
      449
    ],
    "guide": [
      [
        241,
        245,
        278,
        245
      ],
      [
        239,
        449,
        278,
        449
      ]
    ]
  },
  "NAPE_TO_WAIST": {
    "v": "back",
    "kind": "line",
    "xy": [
      200,
      96,
      200,
      245
    ]
  },
  "FRONT_LENGTH_SHOULDER_TO_WAIST": {
    "v": "side",
    "kind": "path",
    "path": "M 212 103 C 231 125 258 155 247 184 S 235 227 240 245",
    "ends": [
      [
        212,
        103
      ],
      [
        240,
        245
      ]
    ],
    "note": "Tape follows the front body over the bust apex rather than a straight drop."
  },
  "TOP_LENGTH": {
    "v": "front",
    "kind": "line",
    "xy": [
      216,
      105,
      216,
      318
    ],
    "note": "Example shirt hem at hip level; use the intended garment length."
  },
  "DRESS_LENGTH": {
    "v": "front",
    "kind": "line",
    "xy": [
      263,
      112,
      263,
      470
    ],
    "guide": [
      [
        248,
        470,
        263,
        470
      ]
    ],
    "note": "Example below-knee hem; mini, midi and maxi lengths differ."
  },
  "SKIRT_LENGTH": {
    "v": "front",
    "kind": "line",
    "xy": [
      200,
      245,
      200,
      449
    ],
    "note": "Example knee-length hem; use the desired skirt length."
  },
  "JACKET_LENGTH": {
    "v": "back",
    "kind": "line",
    "xy": [
      200,
      96,
      200,
      333
    ],
    "note": "Example jacket hem; adjust to the intended hemline."
  },
  "HEAD_CIRCUMFERENCE": {
    "v": "front",
    "kind": "wrap",
    "xy": [
      175,
      45,
      225,
      45
    ]
  }
};
type FigurePart = { d: string; style: 'skin' | 'wear' | 'legwear' | 'contour' | 'face' | 'detail'; pose?: 'straight' | 'bent' };
const FIGURES: Record<GuideBodyView, FigurePart[]> = {
  "front": [
    {
      "d": "M176 37 Q178 21 200 20 Q222 21 224 37 L227 49 Q234 47 233 58 Q231 67 225 68 Q221 80 211 85 L212 96 Q230 101 251 107 Q264 110 270 125 Q285 148 292 181 L303 237 Q306 255 307 278 L310 298 Q317 309 316 326 L314 340 Q311 344 308 340 L306 328 L306 342 Q302 346 299 340 L295 326 Q292 340 289 338 L286 323 Q283 311 288 298 L285 279 Q280 250 274 224 L264 184 L255 165 Q252 203 245 220 Q241 234 242 247 Q248 278 257 307 Q266 333 262 359 Q258 393 253 424 Q247 444 246 462 Q248 491 242 517 L237 556 Q236 571 239 584 Q251 591 251 598 Q242 604 218 599 Q212 597 213 588 L213 568 Q212 548 210 521 Q207 493 209 466 Q207 440 204 411 L200 359 L196 411 Q193 440 191 466 Q193 493 190 521 Q188 548 187 568 L187 588 Q188 597 182 599 Q158 604 149 598 Q149 591 161 584 Q164 571 163 556 L158 517 Q152 491 154 462 Q153 444 147 424 Q142 393 138 359 Q134 333 143 307 Q152 278 158 247 Q159 234 155 220 Q148 203 145 165 L136 184 L126 224 Q120 250 115 279 L112 298 Q117 311 114 323 L111 338 Q108 340 105 326 L101 340 Q98 346 94 342 L94 328 L92 340 Q89 344 86 340 L84 326 Q83 309 90 298 L93 278 Q94 255 97 237 L108 181 Q115 148 130 125 Q136 110 149 107 Q170 101 188 96 L189 85 Q179 80 175 68 Q169 67 167 58 Q166 47 173 49 Z",
      "style": "skin"
    },
    {
      "d": "M188 97 Q200 110 212 97 L250 109 Q260 112 263 124 L256 165 Q254 194 247 217 Q241 235 242 247 Q248 278 257 307 Q262 324 262 343 L205 342 L200 350 L195 342 L138 343 Q138 324 143 307 Q151 278 158 247 Q159 235 153 217 Q146 194 144 165 L137 124 Q140 112 150 109 Z",
      "style": "wear"
    },
    {
      "d": "M138 343 L195 342 L200 350 L205 342 L262 343 Q259 384 251 430 Q245 465 244 500 L237 575 L214 575 L208 502 Q210 463 203 409 L200 360 L197 409 Q190 463 192 502 L186 575 L163 575 L156 500 Q155 465 149 430 Q141 384 138 343 Z",
      "style": "legwear"
    },
    {
      "d": "M188 97 Q200 113 212 97 M188 104 Q174 111 161 111 M212 104 Q226 111 239 111 M144 165 Q159 158 177 170 Q187 178 199 172 M256 165 Q241 158 223 170 Q213 178 201 172 M152 195 Q176 204 200 199 Q224 204 248 195 M159 245 Q200 251 241 245 M143 311 Q172 326 200 326 Q228 326 257 311 M195 342 L200 350 L205 342 M154 451 Q173 455 192 451 M208 451 Q227 455 246 451 M165 571 L187 571 M213 571 L235 571",
      "style": "contour"
    },
    {
      "d": "M180 50 Q187 46 193 50 M207 50 Q213 46 220 50 M200 50 L197 62 L202 64 M194 72 Q200 75 206 72",
      "style": "face"
    },
    {
      "d": "M176 39 Q182 25 201 25 Q221 26 225 40",
      "style": "face"
    },
    {
      "d": "M98 317 L100 329 M104 316 L106 326 M300 316 L298 327 M306 317 L304 329 M165 591 L185 591 M215 591 L235 591",
      "style": "detail"
    }
  ],
  "side": [
    {
      "d": "M177 38 Q180 20 205 20 Q225 25 228 43 L229 49 L239 58 Q242 62 233 65 L230 70 Q230 78 220 82 L214 93 L215 101 Q230 107 236 121 Q247 141 249 162 Q250 174 247 184 Q242 206 240 228 Q238 241 241 252 Q250 281 249 305 Q249 327 238 348 L238 386 Q241 421 240 449 Q247 477 240 513 L233 556 L232 581 Q235 589 249 591 L257 595 Q259 600 251 601 L218 601 Q210 600 211 590 L211 568 Q207 544 208 521 Q203 486 208 466 L203 433 Q196 397 195 361 Q183 344 179 332 Q172 309 174 291 Q176 264 181 246 Q183 232 179 212 Q171 191 173 170 Q172 150 179 135 Q181 116 194 103 L195 91 Q181 85 177 76 Q169 59 177 38 Z",
      "style": "skin"
    },
    {
      "d": "M194 103 L214 94 L215 101 Q230 107 236 121 Q247 141 249 162 Q250 174 247 184 Q242 206 240 228 Q238 241 241 252 Q250 281 249 305 Q249 327 238 348 L195 348 Q183 344 179 332 Q172 309 174 291 Q176 264 181 246 Q183 232 179 212 Q171 191 173 170 Q172 150 179 135 Q181 116 194 103Z",
      "style": "wear"
    },
    {
      "d": "M179 330 Q185 343 195 348 L238 348 L238 386 Q241 421 240 449 Q247 477 240 513 L233 556 L232 575 L211 575 L208 521 Q203 486 208 466 L203 433 Q196 397 195 361 Z",
      "style": "legwear"
    },
    {
      "d": "M194 104 Q204 113 217 101 M179 136 Q193 127 208 129 M245 195 Q222 203 179 195 M181 245 Q208 251 241 245 M176 318 Q211 330 247 319 M209 449 Q224 456 240 449 M211 572 L232 572",
      "style": "contour"
    },
    {
      "d": "M215 48 Q221 45 225 48 M228 70 L221 70 M180 40 Q185 24 204 25 Q222 27 227 41 M198 55 Q188 49 187 60 Q189 68 198 65",
      "style": "face"
    },
    {
      "d": "M209 111 Q223 113 226 130 Q225 161 221 191 L219 230 L216 274 L215 304 Q220 317 218 332 L214 342 Q210 345 208 337 L207 327 L205 337 Q202 341 198 334 L197 321 Q196 310 199 303 L198 275 L197 231 L196 191 Q192 153 195 133 Q196 115 209 111Z",
      "style": "skin",
      "pose": "straight"
    },
    {
      "d": "M198 176 Q209 181 222 176 M197 230 L219 230 M199 302 L215 302 M207 318 L208 332",
      "style": "detail",
      "pose": "straight"
    },
    {
      "d": "M209 111 Q223 113 226 130 L222 187 Q222 211 218 225 Q219 239 237 239 L286 235 L297 236 Q311 242 306 251 Q299 258 285 255 L234 259 Q198 260 193 234 Q194 213 194 187 L195 133 Q196 115 209 111 Z",
      "style": "skin",
      "pose": "bent"
    },
    {
      "d": "M197 188 L222 188 M193 231 Q205 237 219 230 M286 235 L284 255",
      "style": "detail",
      "pose": "bent"
    }
  ],
  "back": [
    {
      "d": "M176 37 Q178 21 200 20 Q222 21 224 37 L227 49 Q234 47 233 58 Q231 67 225 68 Q221 80 211 85 L212 96 Q230 101 251 107 Q264 110 270 125 Q285 148 292 181 L303 237 Q306 255 307 278 L310 298 Q317 309 316 326 L314 340 Q311 344 308 340 L306 328 L306 342 Q302 346 299 340 L295 326 Q292 340 289 338 L286 323 Q283 311 288 298 L285 279 Q280 250 274 224 L264 184 L255 165 Q252 203 245 220 Q241 234 242 247 Q248 278 257 307 Q266 333 262 359 Q258 393 253 424 Q247 444 246 462 Q248 491 242 517 L237 556 Q236 571 239 584 Q251 591 251 598 Q242 604 218 599 Q212 597 213 588 L213 568 Q212 548 210 521 Q207 493 209 466 Q207 440 204 411 L200 359 L196 411 Q193 440 191 466 Q193 493 190 521 Q188 548 187 568 L187 588 Q188 597 182 599 Q158 604 149 598 Q149 591 161 584 Q164 571 163 556 L158 517 Q152 491 154 462 Q153 444 147 424 Q142 393 138 359 Q134 333 143 307 Q152 278 158 247 Q159 234 155 220 Q148 203 145 165 L136 184 L126 224 Q120 250 115 279 L112 298 Q117 311 114 323 L111 338 Q108 340 105 326 L101 340 Q98 346 94 342 L94 328 L92 340 Q89 344 86 340 L84 326 Q83 309 90 298 L93 278 Q94 255 97 237 L108 181 Q115 148 130 125 Q136 110 149 107 Q170 101 188 96 L189 85 Q179 80 175 68 Q169 67 167 58 Q166 47 173 49 Z",
      "style": "skin"
    },
    {
      "d": "M188 97 Q200 110 212 97 L250 109 Q260 112 263 124 L256 165 Q254 194 247 217 Q241 235 242 247 Q248 278 257 307 Q262 324 262 343 L205 342 L200 350 L195 342 L138 343 Q138 324 143 307 Q151 278 158 247 Q159 235 153 217 Q146 194 144 165 L137 124 Q140 112 150 109 Z",
      "style": "wear"
    },
    {
      "d": "M138 343 L195 342 L200 350 L205 342 L262 343 Q259 384 251 430 Q245 465 244 500 L237 575 L214 575 L208 502 Q210 463 203 409 L200 360 L197 409 Q190 463 192 502 L186 575 L163 575 L156 500 Q155 465 149 430 Q141 384 138 343 Z",
      "style": "legwear"
    },
    {
      "d": "M188 97 Q200 103 212 97 M149 113 Q178 126 200 119 Q222 126 251 113 M155 146 Q175 156 189 147 M245 146 Q225 156 211 147 M200 97 L200 300 M159 245 Q200 251 241 245 M143 311 Q173 320 200 330 Q227 320 257 311 M195 342 L200 350 L205 342 M154 451 Q173 455 192 451 M208 451 Q227 455 246 451",
      "style": "contour"
    },
    {
      "d": "M175 41 Q177 23 200 23 Q223 23 225 41 L224 70 Q218 80 211 83 M188 83 Q177 78 176 70",
      "style": "face"
    },
    {
      "d": "M98 317 L100 329 M104 316 L106 326 M300 316 L298 327 M306 317 L304 329 M165 591 L185 591 M215 591 L235 591",
      "style": "detail"
    }
  ]
};

export const GuideMeasurementFigure = memo(function GuideMeasurementFigure({ label, pointKey, view }: { label: string; pointKey: string; view: GuideBodyView }) {
  const { theme, resolvedTheme } = useTheme();
  const dark = resolvedTheme === 'dark';
  const palette = dark
    ? { skin:'#a17b60', outline:'#ddc7b4', wear:'#332e3e', legs:'#40384b', contour:'#9b8da4' }
    : { skin:'#e3c6ae', outline:'#8c7664', wear:'#f8f6fa', legs:'#eae6f0', contour:'#b6aebf' };
  const tape = theme.colors.primary;
  const mark = GUIDE_MEASUREMENT_MARKS[pointKey];
  const shown = mark?.v === view;
  const bent = shown && mark.pose === 'bent';
  const end = ([cx,cy]: Landmark) => <Circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={6} fill={theme.colors.bg} stroke={tape} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />;
  const tapeProps = { fill:'none', stroke:tape, strokeWidth:3.2, strokeLinecap:'round' as const, strokeLinejoin:'round' as const, vectorEffect:'non-scaling-stroke' as const };
  let overlay: React.ReactNode = null;
  if(shown){
    if(mark.kind==='path'){
      overlay=<><Path d={mark.path} {...tapeProps}/>{mark.ends.map(end)}</>;
    } else {
      const [x1,y1,x2,y2]=mark.xy;
      if(mark.kind==='wrap'){
        const cx=(x1+x2)/2,cy=(y1+y2)/2,rx=Math.abs(x2-x1)/2,ry=Math.max(5,Math.min(15,rx/3));
        overlay=<><Path d={`M ${cx-rx} ${cy} Q ${cx} ${cy-ry*2} ${cx+rx} ${cy}`} {...tapeProps} strokeDasharray="6 4" strokeWidth={2.2}/><Path d={`M ${cx-rx} ${cy} Q ${cx} ${cy+ry*2} ${cx+rx} ${cy}`} {...tapeProps}/>{end([cx-rx,cy])}{end([cx+rx,cy])}</>;
      }else if(mark.kind==='ring'){
        overlay=<><Path d={`M ${x1} ${y1-y2} A ${x2} ${y2} 0 0 0 ${x1} ${y1+y2}`} {...tapeProps} strokeDasharray="6 4" strokeWidth={2.2}/><Path d={`M ${x1} ${y1-y2} A ${x2} ${y2} 0 0 1 ${x1} ${y1+y2}`} {...tapeProps}/>{end([x1,y1-y2])}{end([x1,y1+y2])}</>;
      }else{
        overlay=<><Line x1={x1} y1={y1} x2={x2} y2={y2} {...tapeProps}/>{end([x1,y1])}{end([x2,y2])}</>;
      }
    }
  }
  return (
    <Svg width="100%" height="100%" viewBox="65 16 270 590" preserveAspectRatio="xMidYMid meet" accessibilityRole="image" accessibilityLabel={`${label}, ${view} view${shown ? '' : `, tape guide shown in ${mark?.v} view`}`}>
      <G>
        {FIGURES[view].filter(part => !part.pose || part.pose === (bent ? 'bent' : 'straight')).map((part,index) => {
          const fill = part.style==='skin' ? palette.skin : part.style==='wear' ? palette.wear : part.style==='legwear' ? palette.legs : 'none';
          const stroke = ['face','detail','skin'].includes(part.style) ? palette.outline : palette.contour;
          return <Path key={index} d={part.d} fill={fill} stroke={stroke} strokeWidth={fill==='none' ? 1 : 1.4} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />;
        })}
      </G>
      {shown && mark.guide?.map(([x1,y1,x2,y2]) => <Line key={`${x1}-${y1}-${x2}-${y2}`} x1={x1} y1={y1} x2={x2} y2={y2} stroke={tape} strokeWidth={1.5} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />)}
      {overlay}
    </Svg>
  );
});
