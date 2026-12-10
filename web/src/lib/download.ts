export function saveFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // Released once the click has started the download.
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
