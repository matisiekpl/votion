import type { MediaResolver, UploadHandler } from '../src'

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

const sealedPixel = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="#2383e2"/></svg>'

export const demoResolveMedia: MediaResolver = async (src) => {
  if (!src.startsWith('sealed:')) return src
  await new Promise((resolve) => setTimeout(resolve, 50))
  return URL.createObjectURL(new Blob([sealedPixel], { type: 'image/svg+xml' }))
}
