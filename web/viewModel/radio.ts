/** Shared keyboard wrap rule (Arrow keys, Home, End) for roving-tabindex radio groups. */
export function nextRadioOption<T extends string>(
  options: readonly T[],
  current: T,
  key: string,
): T | null {
  const last = options.length - 1;
  if (last < 0) return null;
  const index = options.indexOf(current);
  if (index === -1) return null;
  if (key === "ArrowRight" || key === "ArrowDown") return options[index === last ? 0 : index + 1]!;
  if (key === "ArrowLeft" || key === "ArrowUp") return options[index === 0 ? last : index - 1]!;
  if (key === "Home") return options[0]!;
  if (key === "End") return options[last]!;
  return null;
}
