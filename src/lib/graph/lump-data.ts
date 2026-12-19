import type { StoredLump } from "./types";

// Lumps are kept as base64 text, so a map saves as JSON the same way in the
// browser, in a backup and in a map file.
export function storeLump(name: string, data: Uint8Array): StoredLump {
  let text = "";
  for (let at = 0; at < data.length; at += 0x8000) {
    text += String.fromCharCode(...data.subarray(at, at + 0x8000));
  }
  return { name, data: btoa(text) };
}

export function lumpData({ data }: StoredLump) {
  const text = atob(data);
  const bytes = new Uint8Array(text.length);
  for (let at = 0; at < text.length; at += 1) bytes[at] = text.charCodeAt(at);
  return bytes;
}
