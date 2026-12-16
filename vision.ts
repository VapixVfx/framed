import type { Guide } from './types'

// Free, on-device composition analysis. No image is uploaded and no API key is required.
export async function analyzeComposition(source: HTMLImageElement | HTMLCanvasElement): Promise<Guide[]> {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const width = 240
  const height = Math.max(160, Math.round(width * source.height / source.width))
  canvas.width = width
  canvas.height = height
  ctx.drawImage(source, 0, 0, width, height)
  const { data } = ctx.getImageData(0, 0, width, height)

  const rowBrightness = new Array(height).fill(0)
  const colEdges = new Array(width).fill(0)
  let sum = 0, sum2 = 0, edges = 0
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = (y * width + x) * 4
      const lum = .2126 * data[i] + .7152 * data[i+1] + .0722 * data[i+2]
      sum += lum; sum2 += lum * lum
      rowBrightness[y] += lum
      const right = i + 4
      const down = i + width * 4
      const lr = .2126 * data[right] + .7152 * data[right+1] + .0722 * data[right+2]
      const ld = .2126 * data[down] + .7152 * data[down+1] + .0722 * data[down+2]
      const edge = Math.abs(lum-lr) + Math.abs(lum-ld)
      colEdges[x] += edge
      if (edge > 45) edges++
    }
  }
  const variance = Math.max(0, sum2 / (width*height) - (sum/(width*height)) ** 2)
  const horizon = estimateHorizon(rowBrightness, height)
  const edgeDensity = edges / (width * height)
  const brightness = sum / (width * height)

  // Optional free local object detection. The model is downloaded from Hugging Face
  // on first use and runs on the user's device; there is no inference API or API key.
  let detected: string[] = []
  try {
    detected = await detectObjects(source)
  } catch {
    // Keep the composition assistant useful if model download, WebGPU or WASM fails.
  }

  const baseFrame = { x: .08, y: .07, w: .84, h: .86 }
  const ideas: Guide[] = [
    {
      title: 'The balanced frame',
      subtitle: 'A calm composition with room for the subject.',
      technique: 'Rule of thirds',
      instructions: [
        'Place the strongest subject near one of the thirds intersections.',
        'Keep the edges of the frame intentional; remove distracting objects if possible.',
        'Take a second version with a little more space around the subject.'
      ],
      frame: baseFrame, subject: { x: .67, y: .34 }, horizon,
      score: variance > 1800 ? 'Strong tonal detail' : 'Quiet, minimal scene'
    },
    {
      title: 'The cinematic frame',
      subtitle: 'Use foreground and negative space to create depth.',
      technique: 'Layering & negative space',
      instructions: [
        'Look for something close to the camera to create a foreground layer.',
        'Move until the subject separates clearly from the background.',
        'Leave breathing room in the direction the subject faces or moves.'
      ],
      frame: { x: .12, y: .12, w: .76, h: .76 }, subject: { x: .35, y: .43 },
      horizon: Math.min(.78, Math.max(.22, horizon + .12)), score: 'Depth-focused'
    },
    {
      title: 'The graphic frame',
      subtitle: 'Simplify the scene and emphasize shape, line and symmetry.',
      technique: 'Geometry & leading lines',
      instructions: [
        'Scan the edges for lines that point toward the main subject.',
        'Try a centered version if the scene has strong symmetry.',
        'Keep vertical architecture straight and avoid accidental edge tangencies.'
      ],
      frame: { x: .16, y: .08, w: .68, h: .84 }, subject: { x: .5, y: .5 },
      horizon: .5, score: edgeDensity > .16 ? 'High visual structure' : 'Try a cleaner frame'
    }
  ]
  if (brightness < 65) ideas[0].instructions.unshift('The scene is dark: steady your phone and protect the highlights from bright light sources.')
  if (brightness > 205) ideas[1].instructions.unshift('Bright scene detected: expose for the highlights to retain detail.')
  if (detected.length) {
    const subjectLine = `Objects detected: ${detected.slice(0, 4).join(', ')}.`
    ideas.forEach((idea) => { idea.subtitle = `${idea.subtitle} ${subjectLine}` })
    const human = detected.some(label => /person|man|woman|child/i.test(label))
    if (human) ideas[0].instructions.unshift('A person is visible: try placing them off-centre and leave space in the direction they are facing.')
  }
  return ideas
}

let detectorPromise: Promise<any> | null = null

async function detectObjects(source: HTMLImageElement | HTMLCanvasElement): Promise<string[]> {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const { pipeline } = await import('@huggingface/transformers')
      const hasWebGPU = Boolean((navigator as Navigator & { gpu?: unknown }).gpu)
      return pipeline('object-detection', 'Xenova/detr-resnet-50', {
        device: hasWebGPU ? 'webgpu' : 'wasm'
      } as any)
    })()
  }
  const detector = await detectorPromise
  const output = await detector(source, { threshold: 0.45 })
  return [...new Set((output as Array<{label:string; score:number}>).map(item => item.label))]
}

function estimateHorizon(rows: number[], height: number): number {
  const smooth = rows.map((v, i) => (rows[i-2] ?? v) + (rows[i-1] ?? v) + v + (rows[i+1] ?? v) + (rows[i+2] ?? v))
  let best = Math.round(height * .55), bestDelta = -Infinity
  for (let y = Math.round(height*.25); y < Math.round(height*.8); y++) {
    const delta = Math.abs(smooth[y+2] - smooth[y-2])
    if (delta > bestDelta) { bestDelta = delta; best = y }
  }
  return best / height
}
