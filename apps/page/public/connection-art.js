// The static Rosetta Stone field from GT Cloud's sign-in screens. Use one
// Bayer cell per CSS pixel, including on Retina displays. No animation loop.
document.addEventListener('DOMContentLoaded', () => {
  const canvas = document.querySelector('.connection-picture');
  const caption = document.querySelector('.picture-credit');
  if (!canvas || !caption) return;
  caption.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && caption.open) {
      caption.open = false;
      caption.querySelector('summary').focus();
    }
  });

  const bayer = [
     0, 32,  8, 40,  2, 34, 10, 42,
    48, 16, 56, 24, 50, 18, 58, 26,
    12, 44,  4, 36, 14, 46,  6, 38,
    60, 28, 52, 20, 62, 30, 54, 22,
     3, 35, 11, 43,  1, 33,  9, 41,
    51, 19, 59, 27, 49, 17, 57, 25,
    15, 47,  7, 39, 13, 45,  5, 37,
    63, 31, 55, 23, 61, 29, 53, 21,
  ];
  const image = new Image();
  function draw() {
    const { width, height, left } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    if (!image.src) image.src = '/rosetta.jpg';
    if (!image.complete || !image.naturalWidth) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    canvas.width = Math.ceil(width);
    canvas.height = Math.ceil(height);

    // Cover the whole viewport, aligned left and vertically centered, then
    // crop to the field. The JPEG's red channel is ink coverage.
    const scale = Math.max((left + width) / image.width, height / image.height);
    const h = image.height * scale;
    ctx.drawImage(image, -left, (height - h) / 2, image.width * scale, h);
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const pixels = frame.data;
    const fade = left + width < 1200 ? 96 : width * 0.42;
    for (let x = 0; x < canvas.width; x++) {
      const t = Math.min(1, (x + 0.5) / fade);
      const coverage = t * t * (3 - 2 * t) * 64 / 255;
      for (let y = 0; y < canvas.height; y++) {
        const i = (y * canvas.width + x) * 4;
        const tone = pixels[i];
        const threshold = bayer[(y % 8) * 8 + x % 8] + 0.5;
        pixels[i] = pixels[i + 1] = pixels[i + 2] = 7;
        pixels[i + 3] = tone > 10 && tone * coverage > threshold ? 255 : 0;
      }
    }
    ctx.putImageData(frame, 0, 0);
  }
  image.onload = draw;
  new ResizeObserver(draw).observe(canvas);
});
