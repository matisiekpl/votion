import type { UploadHandler } from '../src'

export const demoUpload: UploadHandler = (file, { onProgress, signal }) =>
  new Promise((resolve, reject) => {
    let progress = 0
    const timer = setInterval(() => {
      progress += 0.2
      onProgress(progress)
      if (progress >= 1) {
        clearInterval(timer)
        if (file.name.includes('fail')) {
          reject(new Error('Simulated failure'))
          return
        }
        resolve({ src: URL.createObjectURL(file), name: file.name, size: file.size, mimeType: file.type })
      }
    }, 120)
    signal.addEventListener('abort', () => {
      clearInterval(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    })
  })
