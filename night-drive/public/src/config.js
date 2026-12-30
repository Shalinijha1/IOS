// Sizes shared by all parts of the scene. Metres.
export const BLOCK = 40; // length of one city block
export const BLOCK_COUNT = 20; // 800 m of street at any time
export const BLOCKS_BEHIND = 1;
export const LAMP_SPACING = BLOCK / 3;
export const LAMP_POST_X = 7.75; // where the pole stands
export const LAMP_LIGHT_X = 5.63; // where the light hangs, at the end of the arm
export const LAMP_LIGHT_Y = 7.1;
export const SIDEWALK_TOP = 0.18;
// The sunset sky (CC0, from Poly Haven). It is only loaded when you switch to sunset.
export const SKY_FILE = 'noordhoek_sunset_4k.hdr';
export const HAZE_START = 110; // from here on, things slowly take the color of the sky behind them
export const HAZE_END = 740;
export const SHADOW_REACH = 125; // sharp shadows from behind the camera to this far ahead
export const WRAP = 4000; // ground patterns count in metres up to here, then start at 0 (without a seam)
// The drawbridge over the canal: one every 960 m.
export const BRIDGE_FIRST = 10; // the block it stands in
export const BRIDGE_EVERY = 24; // blocks
export const CANAL_HALF = 12; // half the width of the canal
export const WATER = -1.6; // height of the canal and the ocean
export const FOG = 0.0021; // light fog: how much of the view it takes per metre
