export type CompressedImage = {
  dataUrl: string;
  bytes: number;
  width: number;
  height: number;
  mimeType: "image/webp" | "image/jpeg";
};

type Options = {
  targetMinBytes?: number;
  targetMaxBytes?: number;
  maxDimension?: number;
};

type Source = {
  image: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
};

// Decodes without size limits; EXIF orientation is applied so phone photos
// are not rotated.
async function decode(file: File): Promise<Source> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: "from-image",
      });
      return {
        image: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // Fall through to <img>, which some browsers decode more formats with.
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return {
      image: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error(
      "This image format is not supported by your browser. Please use JPG, PNG or WebP.",
    );
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Image encoding failed"))),
      type,
      quality,
    ),
  );
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function supportsWebP() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  return canvas.toDataURL("image/webp").startsWith("data:image/webp");
}

/**
 * Compresses an image of any size to WebP (JPEG where the browser cannot
 * encode WebP, e.g. older Safari), aiming for targetMin–targetMax bytes
 * before Base64 encoding while keeping the original aspect ratio.
 */
export async function compressImage(
  file: File,
  {
    targetMinBytes = 60 * 1024,
    targetMaxBytes = 70 * 1024,
    maxDimension = 1280,
  }: Options = {},
): Promise<CompressedImage> {
  if (!file.type.startsWith("image/") && !/\.(heic|heif)$/i.test(file.name))
    throw new Error("Please choose an image file");

  const mimeType = supportsWebP() ? "image/webp" : "image/jpeg";
  const source = await decode(file);

  try {
    let scale = Math.min(1, maxDimension / Math.max(source.width, source.height));
    let best: { blob: Blob; width: number; height: number } | null = null;

    for (let attempt = 0; attempt < 8; attempt++) {
      const width = Math.max(1, Math.round(source.width * scale));
      const height = Math.max(1, Math.round(source.height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Image processing is not supported on this device");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      if (mimeType === "image/jpeg") {
        // JPEG has no alpha; avoid transparent areas turning black.
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, width, height);
      }
      ctx.drawImage(source.image, 0, 0, width, height);

      // Binary search for the highest quality that fits under the max size.
      let low = 0.35;
      let high = 0.92;
      let fit: Blob | null = null;

      const top = await toBlob(canvas, mimeType, high);
      if (top.size <= targetMaxBytes) {
        fit = top;
      } else {
        for (let i = 0; i < 7; i++) {
          const q = (low + high) / 2;
          const blob = await toBlob(canvas, mimeType, q);
          if (blob.size <= targetMaxBytes) {
            fit = blob;
            low = q;
            if (blob.size >= targetMinBytes) break;
          } else {
            high = q;
          }
        }
      }

      if (fit) {
        best = { blob: fit, width, height };
        break;
      }

      // Even low quality is too large at this size: shrink and retry.
      scale *= 0.8;
    }

    if (!best) throw new Error("Unable to compress this image. Please try another photo.");

    return {
      dataUrl: await blobToDataUrl(best.blob),
      bytes: best.blob.size,
      width: best.width,
      height: best.height,
      mimeType,
    };
  } finally {
    source.release();
  }
}
