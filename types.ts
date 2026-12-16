export type Tab = 'scan' | 'develop' | 'gallery' | 'settings'
export type Photo = {
  id: string
  dataUrl: string
  originalUrl: string
  name: string
  createdAt: number
  favorite: boolean
  adjustments: Adjustments
}
export type Adjustments = {
  exposure: number
  contrast: number
  saturation: number
  warmth: number
  fade: number
  grain: number
  vignette: number
  preset: string
}
export type Guide = {
  title: string
  subtitle: string
  technique: string
  instructions: string[]
  frame: { x: number; y: number; w: number; h: number }
  subject: { x: number; y: number }
  horizon: number
  score: string
}
export const DEFAULT_ADJUSTMENTS: Adjustments = {
  exposure: 0, contrast: 0, saturation: 0, warmth: 0,
  fade: 0, grain: 0, vignette: 0, preset: 'Original'
}
