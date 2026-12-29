import {
  hitCanvasRun,
  stripCanvasMarks,
  wordFromRun,
  type CanvasRun,
} from "./canvas-text.js";

type PageCanvasRun = CanvasRun & { canvas: HTMLCanvasElement };

export function canvasPageSource(): string {
  return `${stripCanvasMarks.toString()}\n${hitCanvasRun.toString()}\n${wordFromRun.toString()}\n${canvasAtPoint.toString()}\n${selectCanvasWord.toString()}\n(${installCanvasReader.toString()})();`;
}

function canvasAtPoint(clientX: number, clientY: number): HTMLCanvasElement | undefined {
  return [...document.querySelectorAll("canvas")].find((canvas) => {
    const rect = canvas.getBoundingClientRect();
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      clientX >= rect.left &&
      clientX <= rect.right &&
      clientY >= rect.top &&
      clientY <= rect.bottom
    );
  });
}

function installCanvasReader(): void {
  const page = window as Window & { __tsumugiCanvasRuns?: PageCanvasRun[] };
  if (page.__tsumugiCanvasRuns) return;
  const runs: PageCanvasRun[] = [];
  page.__tsumugiCanvasRuns = runs;

  const proto = CanvasRenderingContext2D.prototype;
  const fillText = proto.fillText;
  const strokeText = proto.strokeText;

  function record(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
    const value = String(text ?? "");
    if (!value) return;
    const metrics = ctx.measureText(value);
    runs.push({
      canvas: ctx.canvas,
      text: value,
      x,
      y,
      width: metrics.width,
      height: Number.parseFloat(ctx.font) || 16,
    });
  }

  proto.fillText = function (text, x, y, maxWidth) {
    record(this, text, x, y);
    return maxWidth === undefined ? fillText.call(this, text, x, y) : fillText.call(this, text, x, y, maxWidth);
  };
  proto.strokeText = function (text, x, y, maxWidth) {
    record(this, text, x, y);
    return maxWidth === undefined
      ? strokeText.call(this, text, x, y)
      : strokeText.call(this, text, x, y, maxWidth);
  };

  document.addEventListener(
    "mouseup",
    (event) => {
      if ((window.getSelection()?.toString() ?? "").trim()) return;
      const canvas =
        event.target instanceof HTMLCanvasElement
          ? event.target
          : canvasAtPoint(event.clientX, event.clientY);
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const localX = ((event.clientX - rect.left) / rect.width) * canvas.width;
      const localY = ((event.clientY - rect.top) / rect.height) * canvas.height;
      const canvasRuns = runs.filter((run) => run.canvas === canvas);
      const run = hitCanvasRun(canvasRuns, localX, localY);
      if (!run) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const word = wordFromRun(run.text, run.x, localX, (value) => ctx.measureText(value).width);
      if (word.length < 2) return;
      selectCanvasWord(word, event.clientX, event.clientY);
    },
    true,
  );
}

function selectCanvasWord(word: string, clientX: number, clientY: number): void {
  document.getElementById("tsumugi-canvas-word")?.remove();
  const span = document.createElement("span");
  span.id = "tsumugi-canvas-word";
  span.textContent = word;
  span.style.position = "fixed";
  span.style.left = `${clientX}px`;
  span.style.top = `${clientY}px`;
  span.style.color = "transparent";
  span.style.pointerEvents = "none";
  document.body.append(span);
  const range = document.createRange();
  range.selectNodeContents(span);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}
