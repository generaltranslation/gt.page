import { useEffect, useRef } from 'react';

// The GT docs release picker uses ordered dithering around its chevrons.
// Only draw in the space after the label, so the text stays unobstructed.
const bayer = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36,
  14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41,
  51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23,
  61, 29, 53, 21,
];

function fade(from: number, to: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export function SwitcherRipple() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const context = canvas.getContext('2d');
    if (!context) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let previous = 0;
    const dots: { x: number; y: number; radius: number; threshold: number }[] =
      [];

    const draw = (time: number) => {
      if (time - previous >= 33 || !previous) {
        previous = time;
        context.clearRect(0, 0, canvas.width, canvas.height);
        const distance = (reduced.matches ? 5.7 : time / 1000) * 4;
        for (const { x, y, radius, threshold } of dots) {
          const phase = (radius - distance) / 7;
          if (Math.abs(phase - Math.round(phase)) < threshold)
            context.fillRect(x, y, 1, 1);
        }
      }
      if (!reduced.matches) frame = requestAnimationFrame(draw);
    };

    const measure = () => {
      cancelAnimationFrame(frame);
      const width = canvas.clientWidth,
        height = canvas.clientHeight;
      if (!width || !height || document.hidden) return;
      canvas.width = width;
      canvas.height = height;
      context.fillStyle = getComputedStyle(canvas).color;
      dots.length = 0;
      // Precompute visibility and distance once per size, not every frame.
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const radius = Math.hypot(
            x + 0.5 - (width - 18),
            y + 0.5 - height / 2
          );
          const strength =
            fade(6, 40, x) *
            fade(9, 13, radius) *
            (0.3 + 0.7 * Math.exp(-radius / (height * 1.6)));
          const level = (bayer[(y % 8) * 8 + (x % 8)]! + 0.5) / 64;
          if (level < strength)
            dots.push({
              x,
              y,
              radius,
              threshold: (1 - level / strength) / 4.5,
            });
        }
      }
      previous = 0;
      draw(performance.now());
    };
    const resize = new ResizeObserver(measure);
    const theme = new MutationObserver(measure);
    resize.observe(canvas);
    theme.observe(document.documentElement, {
      attributeFilter: ['data-theme'],
    });
    reduced.addEventListener('change', measure);
    document.addEventListener('visibilitychange', measure);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      theme.disconnect();
      reduced.removeEventListener('change', measure);
      document.removeEventListener('visibilitychange', measure);
    };
  }, []);
  return <canvas ref={ref} aria-hidden='true' />;
}
