export function mixHexColors(base: string, overlay: string, amount: number): string {
  const baseRgb = parseHexRgb(base);
  const overlayRgb = parseHexRgb(overlay);
  if (!baseRgb || !overlayRgb || !Number.isFinite(amount)) return base;

  const ratio = Math.min(1, Math.max(0, amount));
  return `#${baseRgb
    .map((channel, index) =>
      Math.round(channel + (overlayRgb[index]! - channel) * ratio)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function parseHexRgb(color: string): [number, number, number] | null {
  const hex = color.trim().replace(/^#/, "");
  const normalized =
    hex.length === 3 || hex.length === 4
      ? hex
          .slice(0, 3)
          .split("")
          .map((channel) => `${channel}${channel}`)
          .join("")
      : hex.length === 6 || hex.length === 8
        ? hex.slice(0, 6)
        : null;
  if (!normalized || !/^[0-9a-f]{6}$/i.test(normalized)) return null;
  return [0, 2, 4].map((offset) => Number.parseInt(normalized.slice(offset, offset + 2), 16)) as [
    number,
    number,
    number,
  ];
}
