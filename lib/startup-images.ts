/**
 * The picture an iPhone shows while the installed app opens. iOS makes none
 * from the manifest, as Android does, and only takes one that fits the screen
 * exactly, so there's one per screen size (app/startup/[image]/route.tsx draws
 * them). iOS seems to keep the one from when the app was added to the home
 * screen, so it has to suit both light and dark mode.
 */

/** Every iPhone screen since the SE (2nd generation), XR, and X: width, height, and pixels per point. */
const SCREENS = [
  [375, 667, 2],
  [375, 812, 3],
  [390, 844, 3],
  [393, 852, 3],
  [402, 874, 3],
  [414, 896, 2],
  [414, 896, 3],
  [420, 912, 3],
  [428, 926, 3],
  [430, 932, 3],
  [440, 956, 3],
] as const;

/** Roam's blue, the background of app/icon.svg. Android uses it too (app/manifest.ts). */
export const STARTUP_BACKGROUND = "#1769e0";

export const STARTUP_IMAGES = SCREENS.map(([width, height, scale]) => ({
  file: `${width}x${height}x${scale}.png`,
  width: width * scale,
  height: height * scale,
  scale,
  media: [
    `(device-width: ${width}px)`,
    `(device-height: ${height}px)`,
    `(-webkit-device-pixel-ratio: ${scale})`,
    "(orientation: portrait)",
  ].join(" and "),
}));
