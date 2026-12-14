"use client";

// Moving grid + hover square + film grain background (pasted component), adapted for this project:
// - no Tailwind here, so the utility classes became the `ndg-*` classes in src/styles.css;
// - it fills its parent (absolute) instead of the whole window (fixed, z-50), so it can sit behind a page;
// - the hover square follows the pointer through the page content above it (window listener) instead of
//   needing the canvas itself to be on top;
// - colours are props (spotlight, vignette, hover) so a page can theme it; it holds still for reduced motion.

import React, { useEffect, useRef } from "react";
type Offset = { x: number; y: number };

const setHiDPICanvas = (canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) => {
  const parent = canvas.parentElement;
  const cw = (parent?.clientWidth ?? window.innerWidth) | 0;
  const ch = (parent?.clientHeight ?? window.innerHeight) | 0;
  const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));

  canvas.width = Math.floor(cw * dpr);
  canvas.height = Math.floor(ch * dpr);
  canvas.style.width = cw + "px";
  canvas.style.height = ch + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
};

const originFromOffset = (offset: Offset, cell: number) => ({
  x: -((offset.x % cell) + cell) % cell,
  y: -((offset.y % cell) + cell) % cell,
});

const reducedMotion = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const Noise: React.FC<{ refresh?: number; alpha?: number }> = ({ refresh = 2, alpha = 18 }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d", { alpha: true });
    if (!ctx) return;

    let f = 0;
    let id = 0;
    const S = 512;
    c.width = S;
    c.height = S;
    const img = ctx.createImageData(S, S);

    const draw = () => {
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const v = Math.random() * 255;
        d[i] = v;
        d[i + 1] = v;
        d[i + 2] = v;
        d[i + 3] = alpha;
      }
      ctx.putImageData(img, 0, 0);
    };

    const loop = () => {
      if (f % refresh === 0) draw();
      f++;
      id = requestAnimationFrame(loop);
    };

    if (reducedMotion()) draw();
    else loop();
    return () => cancelAnimationFrame(id);
  }, [refresh, alpha]);

  return <canvas ref={ref} className="ndg-fill ndg-noise" style={{ imageRendering: "pixelated" }} />;
};

interface GridProps {
  squareSize: number;
  borderColor: string;
  vignette?: boolean;
  vignetteColor: string;
  gridOffsetRef: React.MutableRefObject<Offset>;
}

const MovingGrid: React.FC<GridProps> = ({ squareSize, borderColor, vignette = true, vignetteColor, gridOffsetRef }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const raf = useRef<number>();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const draw = () => {
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      ctx.clearRect(0, 0, cw, ch);

      const origin = originFromOffset(gridOffsetRef.current, squareSize);

      ctx.strokeStyle = borderColor;
      for (let x = origin.x; x < cw + squareSize; x += squareSize) {
        ctx.beginPath();
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, ch);
        ctx.stroke();
      }
      for (let y = origin.y; y < ch + squareSize; y += squareSize) {
        ctx.beginPath();
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(cw, y + 0.5);
        ctx.stroke();
      }

      if (vignette) {
        const grad = ctx.createRadialGradient(cw / 2, ch / 2, 0, cw / 2, ch / 2, Math.sqrt(cw * cw + ch * ch) / 2);
        grad.addColorStop(0, "rgba(0,0,0,0)");
        grad.addColorStop(1, vignetteColor);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, cw, ch);
      }

      raf.current = requestAnimationFrame(draw);
    };

    const resize = () => setHiDPICanvas(canvas, ctx);
    resize();
    raf.current = requestAnimationFrame(draw);
    addEventListener("resize", resize);
    return () => {
      removeEventListener("resize", resize);
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [squareSize, borderColor, vignette, vignetteColor, gridOffsetRef]);

  return <canvas ref={canvasRef} className="ndg-canvas" />;
};

interface HoverProps {
  squareSize: number;
  hoverFillColor: string;
  hoverStrokeColor: string;
  hoverGlowColor: string;
  gridOffsetRef: React.MutableRefObject<Offset>;
}

const SquaresInteractive: React.FC<HoverProps> = ({
  squareSize,
  hoverFillColor,
  hoverStrokeColor,
  hoverGlowColor,
  gridOffsetRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hoveredRef = useRef<{ x: number; y: number } | null>(null);
  const raf = useRef<number>();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const draw = () => {
      const cw = canvas.clientWidth;
      const ch = canvas.clientHeight;
      ctx.clearRect(0, 0, cw, ch);

      if (hoveredRef.current) {
        const { x: gx, y: gy } = hoveredRef.current;
        const origin = originFromOffset(gridOffsetRef.current, squareSize);
        const cellX = origin.x + gx * squareSize;
        const cellY = origin.y + gy * squareSize;

        ctx.save();
        ctx.shadowBlur = 18;
        ctx.shadowColor = hoverGlowColor;
        ctx.fillStyle = hoverFillColor;
        ctx.fillRect(cellX, cellY, squareSize, squareSize);
        ctx.restore();

        ctx.lineWidth = 1.25;
        ctx.strokeStyle = hoverStrokeColor;
        ctx.strokeRect(cellX + 0.5, cellY + 0.5, squareSize - 1, squareSize - 1);

        const grad = ctx.createLinearGradient(cellX, cellY, cellX, cellY + squareSize);
        grad.addColorStop(0, "rgba(255,255,255,0.20)");
        grad.addColorStop(1, "rgba(255,255,255,0.05)");
        ctx.fillStyle = grad;
        ctx.fillRect(cellX, cellY, squareSize, squareSize);
      }

      raf.current = requestAnimationFrame(draw);
    };

    // The page content sits above this canvas, so follow the pointer on the window.
    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      if (mouseX < 0 || mouseY < 0 || mouseX > rect.width || mouseY > rect.height) {
        hoveredRef.current = null;
        return;
      }
      const origin = originFromOffset(gridOffsetRef.current, squareSize);
      hoveredRef.current = {
        x: Math.floor((mouseX - origin.x) / squareSize),
        y: Math.floor((mouseY - origin.y) / squareSize),
      };
    };
    const onLeave = () => {
      hoveredRef.current = null;
    };
    const resize = () => setHiDPICanvas(canvas, ctx);

    resize();
    raf.current = requestAnimationFrame(draw);
    addEventListener("resize", resize);
    addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerleave", onLeave);

    return () => {
      removeEventListener("resize", resize);
      removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [squareSize, hoverFillColor, hoverStrokeColor, hoverGlowColor, gridOffsetRef]);

  return <canvas ref={canvasRef} className="ndg-canvas" />;
};

/* =========================
   Final combined component
   ========================= */
type Direction = "right" | "left" | "up" | "down" | "diagonal";

interface CombinedProps {
  showGrid?: boolean;
  direction?: Direction;
  speed?: number;
  squareSize?: number;

  // Base and grid styling
  background?: string;
  spotlight?: string;
  borderColor?: string;
  vignette?: boolean;
  vignetteColor?: string;

  // Hover styling
  hoverFillColor?: string;
  hoverStrokeColor?: string;
  hoverGlowColor?: string;

  className?: string;
}

export default function Component({
  showGrid = true,
  direction = "diagonal",
  speed = 0.6,
  squareSize = 44,
  background = "#0a0a0a",
  spotlight = "rgba(37,99,235,0.35)",
  borderColor = "rgba(255,255,255,0.12)",
  vignette = true,
  vignetteColor = "#060010",
  hoverFillColor = "rgba(37,99,235,0.03)",
  hoverStrokeColor = "rgba(148,163,184,0.10)",
  hoverGlowColor = "rgba(37,99,235,0.15)",
  className = "",
}: CombinedProps) {
  const gridOffsetRef = useRef<Offset>({ x: 0, y: 0 });
  const raf = useRef<number>();

  // Single animation loop for the offset shared by both canvases
  useEffect(() => {
    if (reducedMotion()) return;
    const tick = () => {
      const v = Math.max(speed, 0.1);
      const s = squareSize;
      switch (direction) {
        case "right":
          gridOffsetRef.current.x = (gridOffsetRef.current.x - v + s) % s;
          break;
        case "left":
          gridOffsetRef.current.x = (gridOffsetRef.current.x + v + s) % s;
          break;
        case "up":
          gridOffsetRef.current.y = (gridOffsetRef.current.y + v + s) % s;
          break;
        case "down":
          gridOffsetRef.current.y = (gridOffsetRef.current.y - v + s) % s;
          break;
        case "diagonal":
        default:
          gridOffsetRef.current.x = (gridOffsetRef.current.x - v + s) % s;
          gridOffsetRef.current.y = (gridOffsetRef.current.y - v + s) % s;
          break;
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
    };
  }, [direction, speed, squareSize]);

  return (
    <div className={`ndg ${className}`} style={{ background }} aria-hidden="true">
      {/* soft spotlight tone */}
      <div className="ndg-fill" style={{ background: `radial-gradient(circle 620px at 50% 200px, ${spotlight}, transparent 70%)` }} />

      {showGrid && (
        <div className="ndg-fill">
          <MovingGrid
            squareSize={squareSize}
            borderColor={borderColor}
            vignette={vignette}
            vignetteColor={vignetteColor}
            gridOffsetRef={gridOffsetRef}
          />
        </div>
      )}

      {/* interactive hover cell */}
      <div className="ndg-fill">
        <SquaresInteractive
          squareSize={squareSize}
          hoverFillColor={hoverFillColor}
          hoverStrokeColor={hoverStrokeColor}
          hoverGlowColor={hoverGlowColor}
          gridOffsetRef={gridOffsetRef}
        />
      </div>

      {/* grain + bottom vignette */}
      <div className="ndg-fill">
        <Noise refresh={2} alpha={18} />
      </div>
      <div className="ndg-fill ndg-fade" />
    </div>
  );
}
