import { MAX_POC_IMAGE_BYTES } from "@famigo/contracts/poc-constants";
import { fitWithin } from "@famigo/contracts/poc-client";

/** 計畫 A：受邀家長整理自己的通知（docs/poc/A-upload-poc-plan.md）。共用部分在 @famigo/contracts/poc-client。 */
export { CONSENT_POINTS, extractMyNotice, fitWithin, taipeiToday, type MyInput, type PocResult } from "@famigo/contracts/poc-client";

/**
 * 在手機上縮小照片並重新編碼成 JPEG：會去掉 EXIF（含 GPS），也把 HEIC 等格式轉成 JPEG。
 * 長邊先縮到 2000px；仍超過上限就再縮小。
 */
export async function preparePhoto(file: File): Promise<{ imageBase64: string; mediaType: "image/jpeg" }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  for (const max of [2000, 1600, 1200]) {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, max);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    if (blob && blob.size <= MAX_POC_IMAGE_BYTES) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      bitmap.close();
      return { imageBase64: btoa(bin), mediaType: "image/jpeg" };
    }
  }
  bitmap.close();
  throw new Error("PHOTO_TOO_LARGE");
}
