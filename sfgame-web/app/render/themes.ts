import type { ThemeId } from '../game/types.ts'

export type Flora =
  | 'round'
  | 'blossom'
  | 'bush'
  | 'pine'
  | 'acacia'
  | 'cactus'
  | 'rock'
  | 'crystal'
  | 'mushroom'
  | 'lolly'
  | 'coral'
  | 'spike'
export type Weather = 'petal' | 'ember' | 'snow' | 'firefly' | 'confetti' | 'stardust'

export interface Theme {
  sky: [number, number, number]
  sun: number
  // 太阳/月亮在画面中的位置（0..1，y 向上）与半径
  sunAt: [number, number, number]
  moon: boolean
  // 暗景：界面玻璃用深色面、白字
  dark?: true
  stars: number
  aurora: number
  light: number
  lightPower: number
  lightDir: [number, number, number]
  hemi: [number, number, number]
  grass: [number, number]
  rock: [number, number, number]
  deep: number
  sea: [number, number]
  far: [number, number]
  blade: number
  wind: number
  goal: number
  bloom: number
  flora: [Flora, number][]
  floraTint: number[]
  weather: Weather
  weatherTint: number
}

export const THEME_DEFS: Record<ThemeId, Theme> = {
  dawn: {
    sky: [0x4fa9e0, 0x9fd8ee, 0xffe8c4],
    sun: 0xfff0c0,
    sunAt: [0.2, 0.8, 0.055],
    moon: false,
    stars: 0,
    aurora: 0,
    light: 0xfff0d2,
    lightPower: 2.2,
    lightDir: [-0.55, 0.9, 0.62],
    hemi: [0xcfeaff, 0xd9b48c, 1.55],
    grass: [0x8fce5a, 0x62ad4d],
    rock: [0xd99a6c, 0xc17f58, 0xe8b384],
    deep: 0x8a5548,
    sea: [0xf3d9c4, 0xffffff],
    far: [0x6fb3b8, 0xb5dcdc],
    blade: 0xa6dc62,
    wind: 0xffffff,
    goal: 0x12b886,
    bloom: 0.55,
    flora: [
      ['round', 3],
      ['blossom', 2],
      ['bush', 3],
      ['rock', 1],
    ],
    floraTint: [0xffffff, 0xf2ffd8, 0xe0f7d0],
    weather: 'petal',
    weatherTint: 0xffb7c9,
  },
  ember: {
    sky: [0x3d3a78, 0xd8607a, 0xffc37a],
    sun: 0xffb45e,
    sunAt: [0.24, 0.52, 0.085],
    moon: false,
    stars: 0.15,
    aurora: 0,
    light: 0xffb877,
    lightPower: 2.5,
    lightDir: [-0.8, 0.62, 0.6],
    hemi: [0xc78fc0, 0xa8583c, 1.35],
    grass: [0xe9ae48, 0xcf8436],
    rock: [0xc35f45, 0xa84a40, 0xdd8455],
    deep: 0x5c2a3c,
    sea: [0xd96a6e, 0xffcf9a],
    far: [0x7d4273, 0xc9677a],
    blade: 0xf3c057,
    wind: 0xffeed2,
    goal: 0x27e0a4,
    bloom: 0.75,
    flora: [
      ['acacia', 3],
      ['cactus', 2],
      ['rock', 3],
      ['bush', 1],
    ],
    floraTint: [0xffffff, 0xffe2b0, 0xffd0a0],
    weather: 'ember',
    weatherTint: 0xffa03c,
  },
  frost: {
    sky: [0x3f6fb5, 0x8fbfe6, 0xeaf6ff],
    sun: 0xffffff,
    sunAt: [0.22, 0.76, 0.04],
    moon: false,
    stars: 0,
    aurora: 0.35,
    light: 0xf3f8ff,
    lightPower: 1.85,
    lightDir: [-0.5, 0.95, 0.6],
    hemi: [0xbcdcff, 0x8fa4c8, 1.6],
    grass: [0xf6fbff, 0xd2e6f7],
    rock: [0x7f9cc4, 0x6883b0, 0x9bb6d8],
    deep: 0x3c5486,
    sea: [0xb9d6ee, 0xffffff],
    far: [0x6f97c6, 0xb4d2ea],
    blade: 0xe6f3ff,
    wind: 0xffffff,
    goal: 0xff5d7a,
    bloom: 0.5,
    flora: [
      ['pine', 5],
      ['spike', 2],
      ['rock', 2],
    ],
    floraTint: [0xffffff, 0xe8f4ff, 0xd8ecf8],
    weather: 'snow',
    weatherTint: 0xffffff,
  },
  night: {
    sky: [0x0c1033, 0x35307a, 0xb56aa6],
    sun: 0xf4f0ff,
    sunAt: [0.2, 0.8, 0.042],
    moon: true,
    dark: true,
    stars: 1,
    aurora: 0,
    light: 0xb9b4ff,
    lightPower: 2.3,
    lightDir: [-0.6, 0.9, 0.7],
    hemi: [0x7c78e0, 0x4a3570, 1.7],
    grass: [0x3fa59a, 0x2b7a86],
    rock: [0x5b539c, 0x47417f, 0x7468b4],
    deep: 0x231f4d,
    sea: [0x4b3f8c, 0xb98fd0],
    far: [0x2d2b66, 0x5e4a92],
    blade: 0x58cdb5,
    wind: 0xcfd6ff,
    goal: 0xffd166,
    bloom: 0.95,
    flora: [
      ['mushroom', 4],
      ['pine', 2],
      ['crystal', 2],
      ['rock', 1],
    ],
    floraTint: [0xffffff, 0xd8d0ff, 0xc8fff0],
    weather: 'firefly',
    weatherTint: 0xd8ff8a,
  },
  candy: {
    sky: [0x6cc3f2, 0xc2dcff, 0xffd3e4],
    sun: 0xfff6d8,
    sunAt: [0.8, 0.8, 0.055],
    moon: false,
    stars: 0,
    aurora: 0,
    light: 0xfff4e6,
    lightPower: 1.9,
    lightDir: [0.55, 0.9, 0.65],
    hemi: [0xdcecff, 0xffb9cf, 1.6],
    grass: [0x86e3c0, 0x5cc9ae],
    rock: [0xf7a1b8, 0xfcc6cf, 0xee86a8],
    deep: 0xb65a8c,
    sea: [0xffc7dc, 0xffffff],
    far: [0xa9b8ee, 0xe0c9ef],
    blade: 0xa8f0d2,
    wind: 0xffffff,
    goal: 0x7a5cff,
    bloom: 0.6,
    flora: [
      ['lolly', 5],
      ['blossom', 2],
      ['bush', 2],
    ],
    floraTint: [0xffffff, 0xffd6e6, 0xd6f0ff, 0xfff0c2],
    weather: 'confetti',
    weatherTint: 0xffffff,
  },
  cosmos: {
    sky: [0x050a26, 0x123a66, 0x2f9c98],
    sun: 0xd8fff4,
    sunAt: [0.82, 0.8, 0.032],
    moon: true,
    dark: true,
    stars: 1,
    aurora: 1,
    light: 0xa9f0ff,
    lightPower: 2.2,
    lightDir: [0.6, 0.9, 0.7],
    hemi: [0x4f8fd0, 0x243a6e, 1.8],
    grass: [0x37d6b0, 0x1f9a9e],
    rock: [0x2f4a7c, 0x243a68, 0x406096],
    deep: 0x101c40,
    sea: [0x1c5a7a, 0x6fe0d0],
    far: [0x143158, 0x266a86],
    blade: 0x5df5cf,
    wind: 0xbff8ff,
    goal: 0xffc857,
    bloom: 1.05,
    flora: [
      ['crystal', 4],
      ['coral', 3],
      ['mushroom', 1],
      ['rock', 1],
    ],
    floraTint: [0xffffff, 0xc4f4ff, 0xe6d0ff],
    weather: 'stardust',
    weatherTint: 0xaef7ff,
  },
}
