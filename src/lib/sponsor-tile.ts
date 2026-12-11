export type SponsorTile = "light" | "dark";

/**
 * Picks the tile behind a sponsor logo from its pixels (RGBA, e.g. a small canvas
 * sample), so it shows in both light and dark themes:
 * - a logo that fills its own background (a JPEG, a logo on a white box): light
 * - a mostly white / very light logo on transparency: dark
 * - anything else (dark or colorful on transparency): light
 */
export function tileFor(pixels: Uint8ClampedArray): SponsorTile {
  let visible = 0;
  let total = 0;
  let light = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    total++;
    const alpha = pixels[i + 3];
    if (alpha < 128) continue;
    visible++;
    // Relative luminance (0–1)
    const lum = (0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2]) / 255;
    light += lum;
  }
  if (!visible || visible / total > 0.95) return "light";
  return light / visible > 0.7 ? "dark" : "light";
}
