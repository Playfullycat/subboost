const UNSAFE_FILENAME_CHARS = new Set(["<", ">", ":", '"', "/", "\\", "|", "?", "*"]);
const MAX_FILE_SLUG_LENGTH = 64;
const DEFAULT_QR_PNG_SIZE = 480;
const DEFAULT_QR_PNG_PADDING = 24;
const DEFAULT_QR_PNG_BACKGROUND = "#ffffff";

function stripUnsafeFilenameChars(value: string): string {
  let result = "";
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code <= 0x1f || UNSAFE_FILENAME_CHARS.has(char)) continue;
    result += char;
  }
  return result;
}

export function toSafeFileSlug(name: string, fallback = "subscription"): string {
  const normalized = stripUnsafeFilenameChars(name)
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[\s.-]+|[\s.-]+$/g, "")
    .slice(0, MAX_FILE_SLUG_LENGTH)
    .replace(/[\s.-]+$/g, "");

  return normalized || fallback;
}

export function buildQrFileName(name?: string): string {
  return `${toSafeFileSlug(name ?? "")}-qr.png`;
}

export interface DownloadQrPngOptions {
  padding?: number;
  background?: string;
  size?: number;
}

function loadImage(ImageCtor: typeof Image, src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new ImageCtor();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Failed to load QR SVG image"));
    image.src = src;
  });
}

export async function downloadQrSvgAsPng(
  svg: SVGSVGElement | null,
  fileName: string,
  options?: DownloadQrPngOptions
): Promise<boolean> {
  if (!svg) return false;

  const doc = globalThis.document;
  const Serializer = globalThis.XMLSerializer;
  const ImageCtor = globalThis.Image;
  if (!doc?.body || !Serializer || !ImageCtor) {
    return false;
  }

  const size = options?.size ?? DEFAULT_QR_PNG_SIZE;
  const padding = options?.padding ?? DEFAULT_QR_PNG_PADDING;
  const background = options?.background ?? DEFAULT_QR_PNG_BACKGROUND;
  const urlApi = globalThis.URL;
  const useObjectUrl =
    typeof globalThis.Blob === "function" &&
    typeof urlApi?.createObjectURL === "function" &&
    typeof urlApi?.revokeObjectURL === "function";

  let objectUrl: string | null = null;
  try {
    const serialized = new Serializer().serializeToString(svg);
    const imageUrl = useObjectUrl
      ? (objectUrl = urlApi.createObjectURL(
          new globalThis.Blob([serialized], { type: "image/svg+xml;charset=utf-8" })
        ))
      : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;

    const image = await loadImage(ImageCtor, imageUrl);
    const canvas = doc.createElement("canvas");
    const canvasSize = size + padding * 2;
    canvas.width = canvasSize;
    canvas.height = canvasSize;

    const ctx = canvas.getContext("2d");
    if (!ctx) return false;

    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvasSize, canvasSize);
    ctx.drawImage(image, padding, padding, size, size);

    const pngDataUrl = canvas.toDataURL("image/png");
    const link = doc.createElement("a");
    link.href = pngDataUrl;
    link.download = fileName;
    link.rel = "noopener";
    doc.body.appendChild(link);
    try {
      link.click();
    } finally {
      link.remove();
    }
    return true;
  } catch {
    return false;
  } finally {
    if (objectUrl) {
      urlApi.revokeObjectURL(objectUrl);
    }
  }
}
