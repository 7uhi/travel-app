/**
 * The picture an iPhone shows while the installed app opens. iOS makes none
 * from the manifest, as Android does, and only takes one that fits the screen
 * exactly, so there's one per screen size, in light and dark
 * (app/startup/[image]/route.tsx draws them).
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

export const STARTUP_IMAGES = SCREENS.flatMap(([width, height, scale]) =>
  (["light", "dark"] as const).map((theme) => ({
    file: `${width}x${height}x${scale}-${theme}.png`,
    width: width * scale,
    height: height * scale,
    scale,
    theme,
    media: [
      `(prefers-color-scheme: ${theme})`,
      `(device-width: ${width}px)`,
      `(device-height: ${height}px)`,
      `(-webkit-device-pixel-ratio: ${scale})`,
      "(orientation: portrait)",
    ].join(" and "),
  })),
);
