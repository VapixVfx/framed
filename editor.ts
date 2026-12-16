import type { Adjustments } from './types'

export function renderEditedImage(src: string, a: Adjustments, maxSize = 2400): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(image.naturalWidth * scale)
      canvas.height = Math.round(image.naturalHeight * scale)
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      const preset = a.preset
      const presetContrast = preset === 'Cinematic 800' ? 1.18 : preset === 'Muted Chrome' ? 1.12 : 1
      const presetSat = preset === 'Monochrome' ? 0 : preset === 'Golden 200' ? 1.16 : preset === 'Faded Summer' ? .82 : 1
      const brightness = Math.pow(2, a.exposure / 100)
      ctx.filter = `brightness(${brightness}) contrast(${1 + (a.contrast/100) * .8} ) saturate(${presetSat * (1+a.saturation/100)}) sepia(${Math.max(0, a.warmth/160 + (preset === 'Golden 200' ? .12 : 0))})`
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      ctx.filter = 'none'
      const frame = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const d = frame.data
      const fade = a.fade / 100
      const warmth = a.warmth / 100
      for (let y = 0; y < canvas.height; y++) {
        for (let x = 0; x < canvas.width; x++) {
          const i = (y * canvas.width + x) * 4
          let r=d[i], g=d[i+1], b=d[i+2]
          if (preset === 'Monochrome') {
            const l = .2126*r + .7152*g + .0722*b
            r=g=b=l
          }
          r = r*(1-fade*.16) + 22*fade
          g = g*(1-fade*.16) + 19*fade
          b = b*(1-fade*.16) + 16*fade
          r += warmth*18; b -= warmth*12
          if (a.grain > 0) {
            const n = (Math.random()-.5) * a.grain * .65
            r += n; g += n; b += n
          }
          if (a.vignette > 0) {
            const nx = (x/canvas.width-.5)*2, ny=(y/canvas.height-.5)*2
            const v = Math.max(0, nx*nx+ny*ny-.15) * (a.vignette/100) * 55
            r-=v; g-=v; b-=v
          }
          d[i]=Math.max(0,Math.min(255,r)); d[i+1]=Math.max(0,Math.min(255,g)); d[i+2]=Math.max(0,Math.min(255,b))
        }
      }
      ctx.putImageData(frame, 0, 0)
      resolve(canvas.toDataURL('image/jpeg', .94))
    }
    image.onerror = reject
    image.src = src
  })
}
