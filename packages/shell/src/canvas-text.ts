export type CanvasRun = {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export function hitCanvasRun(
  runs: CanvasRun[],
  localX: number,
  localY: number,
): CanvasRun | undefined {
  return runs.find((run) => {
    const top = run.y - run.height;
    return localX >= run.x && localX <= run.x + run.width && localY >= top && localY <= run.y + 4;
  });
}

export function wordFromRun(
  text: string,
  runX: number,
  localX: number,
  measure: (value: string) => number,
): string {
  let cursor = runX;
  for (const part of text.split(/(\s+)/)) {
    const width = measure(part);
    if (localX >= cursor && localX <= cursor + width) return part.trim();
    cursor += width;
  }
  return "";
}
