// Reads a photo on the phone itself; the photo is never uploaded.
import Tesseract from "./vendor/tesseract.esm.min.js";

const here = path => new URL(path, import.meta.url).href;
let starting;
export function startReader() {
  starting ??= Tesseract.createWorker("eng", 1, {
    workerPath: here("vendor/worker.min.js"), corePath: here("vendor"), langPath: here("vendor"), workerBlobURL: false,
  }).catch(err => { starting = undefined; throw err; });
  return starting;
}

// Evens out shadows, which otherwise hide whole rows: each pixel is divided by its surroundings' brightness.
function flatten(ctx, w, h) {
  const img = ctx.getImageData(0, 0, w, h), px = img.data, W = w + 1, R = 50;
  const grey = new Uint8Array(w * h), sum = new Float64Array(W * (h + 1));
  for (let y = 0, i = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++, i++) {
      row += grey[i] = px[i * 4] * .299 + px[i * 4 + 1] * .587 + px[i * 4 + 2] * .114;
      sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + row;
    }
  }
  for (let y = 0, i = 0; y < h; y++) {
    const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
    for (let x = 0; x < w; x++, i++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1);
      const mean = (sum[y1 * W + x1] - sum[y0 * W + x1] - sum[y1 * W + x0] + sum[y0 * W + x0]) / ((y1 - y0) * (x1 - x0));
      px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = Math.min(255, grey[i] / Math.max(1, mean) * 200);
    }
  }
  ctx.putImageData(img, 0, 0);
}

export async function readPhoto(file) {
  const photo = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = 2400 / Math.max(photo.width, photo.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(photo.width * scale);
  canvas.height = Math.round(photo.height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
  photo.close();
  flatten(ctx, canvas.width, canvas.height);
  const worker = await startReader(), readings = [];
  for (const mode of ["4", "6"]) {  // two page layouts: each catches rows the other can miss
    await worker.setParameters({ tessedit_pageseg_mode: mode });
    readings.push((await worker.recognize(canvas)).data.text.split("\n"));
  }
  return readings;
}
