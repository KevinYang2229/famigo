/**
 * 在手機上把分享進來的照片重新編碼成 JPEG：去掉 EXIF（含 GPS）、HEIC 轉檔、長邊縮到 2000px，
 * 仍超過 3 MB 再縮小。和網頁版 preparePhoto 規則相同。
 */
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { fitWithin } from "@famigo/contracts/src/poc-client";
import { MAX_POC_IMAGE_BYTES } from "@famigo/contracts/src/poc-constants";

export async function preparePhoto(path: string): Promise<string> {
  const original = await ImageManipulator.manipulate(path).renderAsync();
  for (const max of [2000, 1600, 1200]) {
    const size = fitWithin(original.width, original.height, max);
    const img = await ImageManipulator.manipulate(path).resize(size).renderAsync();
    const out = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
    // base64 長度 × 3/4 ≈ 實際位元組
    if (out.base64 && (out.base64.length * 3) / 4 <= MAX_POC_IMAGE_BYTES) return out.base64;
  }
  throw new Error("PHOTO_TOO_LARGE");
}
