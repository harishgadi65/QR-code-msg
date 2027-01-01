/**
 * Uploads a file straight from the browser to Firebase Storage using a short-lived
 * signed URL minted by our backend (see /qr/:qrId/upload-init) — the file's bytes
 * never pass through our own server, same reason driveUpload.ts worked this way.
 */
export function uploadFileToStorage(uploadUrl: string, file: File | Blob, onProgress?: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('PUT', uploadUrl)
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream')
    // 60s instead of the browser's default (often several minutes) so a stalled
    // mobile upload fails fast with a clear reason instead of just hanging.
    xhr.timeout = 60_000

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve()
      else reject(new Error('Upload failed. Please try again.'))
    }
    xhr.onerror = () => reject(new Error('Network error while uploading. Please try again.'))
    xhr.ontimeout = () => reject(new Error('Upload timed out. Please try again on a stronger connection.'))
    xhr.send(file)
  })
}
