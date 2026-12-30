export type CanvasRun = {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export function stripCanvasMarks(text: string): string {
  return text.replace(/[\u202A-\u202E\u2066-\u2069]/g, "");
}

export function hitCanvasRun(
  runs: CanvasRun[],
  localX: number,
  localY: number,
): CanvasRun | undefined {
  for (let index = runs.length - 1; index >= 0; index -= 1) {
    const run = runs[index];
    if (!run) continue;
    const top = run.y - run.height;
    if (localX >= run.x && localX <= run.x + run.width && localY >= top && localY <= run.y + 4) {
      return run;
    }
  }
  return undefined;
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
    if (localX >= cursor && localX <= cursor + width) return stripCanvasMarks(part).trim();
    cursor += width;
  }
  return "";
}
