import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Aperture, Camera, CameraOff, ChevronDown, ChevronLeft, ChevronRight, CircleHelp,
  Download, Flashlight, Grid2X2, Heart, ImagePlus, Images, Info, Layers3, LoaderCircle,
  Maximize2, Moon, MoreHorizontal, RotateCcw, Scan, Settings2, SlidersHorizontal,
  Sparkles, Sun, SwitchCamera, Trash2, Upload, X
} from 'lucide-react'
import { analyzeComposition } from './vision'
import { renderEditedImage } from './editor'
import { clearPhotos, deletePhoto, getPhotos, savePhoto } from './storage'
import { DEFAULT_ADJUSTMENTS, type Adjustments, type Guide, type Photo, type Tab } from './types'

const PRESETS = [
  { name: 'Original', hint: 'Natural' },
  { name: 'Soft Portrait', hint: 'Gentle' },
  { name: 'Golden 200', hint: 'Warm' },
  { name: 'Muted Chrome', hint: 'Cool' },
  { name: 'Classic 400', hint: 'Balanced' },
  { name: 'Cinematic 800', hint: 'Moody' },
  { name: 'Faded Summer', hint: 'Faded' },
  { name: 'Monochrome', hint: 'B&W' },
  { name: 'Night Negative', hint: 'Deep' }
]

function App() {
  const [tab, setTab] = useState<Tab>('scan')
  const [photos, setPhotos] = useState<Photo[]>([])
  const [streaming, setStreaming] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [facing, setFacing] = useState<'environment'|'user'>('environment')
  const [grid, setGrid] = useState(true)
  const [torch, setTorch] = useState(false)
  const [guides, setGuides] = useState<Guide[]>([])
  const [activeGuide, setActiveGuide] = useState(0)
  const [scanning, setScanning] = useState(false)
  const [scanMessage, setScanMessage] = useState('')
  const [editing, setEditing] = useState<Photo|null>(null)
  const [adjustments, setAdjustments] = useState<Adjustments>(DEFAULT_ADJUSTMENTS)
  const [editedPreview, setEditedPreview] = useState('')
  const [showInfo, setShowInfo] = useState(false)
  const [installPrompt, setInstallPrompt] = useState<any>(null)
  const [isInstalled, setIsInstalled] = useState(false)
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream|null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const uploadRef = useRef<HTMLInputElement>(null)
  const previewRef = useRef<HTMLImageElement>(null)
  const [cameraReady, setCameraReady] = useState(false)

  const refreshPhotos = useCallback(async () => {
    try { setPhotos(await getPhotos()) } catch { /* IndexedDB may be unavailable in private mode */ }
  }, [])

  useEffect(() => { refreshPhotos() }, [refreshPhotos])
  useEffect(() => {
    const handler = (e: any) => { e.preventDefault(); setInstallPrompt(e) }
    window.addEventListener('beforeinstallprompt', handler)
    setIsInstalled(window.matchMedia('(display-mode: standalone)').matches)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach(t => t.stop())
    streamRef.current = null
    setStreaming(false); setCameraReady(false)
  }, [])

  const startCamera = useCallback(async () => {
    stopCamera()
    setCameraError('')
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera access is not available here. Open Framed over HTTPS or choose a photo instead.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } }
      })
      streamRef.current = stream
      // Render the video element first; the effect below attaches the stream
      // after React has mounted the preview element.
      setStreaming(true)
    } catch (e: any) {
      setCameraError(e?.name === 'NotAllowedError' ? 'Camera permission was denied. Allow camera access in your browser settings.' : 'Could not open the camera. Try switching cameras or uploading a photo.')
    }
  }, [facing, stopCamera])

  useEffect(() => {
    if (!streaming || !videoRef.current || !streamRef.current) return
    const video = videoRef.current
    video.srcObject = streamRef.current
    video.play()
      .then(() => setCameraReady(true))
      .catch(() => {
        setCameraReady(false)
        setCameraError('The camera opened, but the video preview could not start. Check browser permissions and try again.')
      })
  }, [streaming])

  useEffect(() => {
    if (tab === 'scan' && !editing) startCamera()
    else stopCamera()
    return () => stopCamera()
  }, [tab, editing, startCamera, stopCamera])

  useEffect(() => {
    if (!editing) return
    let cancelled = false
    renderEditedImage(editing.originalUrl, adjustments).then(url => { if (!cancelled) setEditedPreview(url) })
    return () => { cancelled = true }
  }, [editing, adjustments])

  const capture = async () => {
    const video = videoRef.current
    if (!video || !video.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth; canvas.height = video.videoHeight
    canvas.getContext('2d')!.drawImage(video, 0, 0)
    await addPhoto(canvas.toDataURL('image/jpeg', .96))
  }

  const addPhoto = async (url: string) => {
    const photo: Photo = {
      id: crypto.randomUUID(), dataUrl: url, originalUrl: url,
      name: `FRAMED_${new Date().toISOString().slice(0,10)}`,
      createdAt: Date.now(), favorite: false, adjustments: DEFAULT_ADJUSTMENTS
    }
    try { await savePhoto(photo); await refreshPhotos(); setEditing(photo); setAdjustments(DEFAULT_ADJUSTMENTS); setTab('develop') }
    catch { setScanMessage('Could not save this image. Check available device storage.') }
  }

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track) { setScanMessage('Open the camera to use the torch.'); return }
    const capabilities = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean }
    if (!capabilities.torch) { setScanMessage('Torch is not supported by this camera or browser.'); return }
    try {
      const next = !torch
      await track.applyConstraints({ advanced: [{ torch: next } as unknown as MediaTrackConstraintSet] } as MediaTrackConstraints)
      setTorch(next)
    } catch {
      setScanMessage('The camera could not change its torch setting.')
    }
  }

  const runScan = async () => {
    const video = videoRef.current
    if (!video || !video.videoWidth) { setScanMessage('Start the camera or upload a photograph first.'); return }
    setScanning(true); setScanMessage('Reading light, lines and visual balance…')
    try {
      const canvas = document.createElement('canvas')
      canvas.width = video.videoWidth; canvas.height = video.videoHeight
      canvas.getContext('2d')!.drawImage(video, 0, 0)
      const result = await analyzeComposition(canvas)
      setGuides(result); setActiveGuide(0); setScanMessage('Three composition ideas are ready.')
    } catch { setScanMessage('Could not analyse this frame. Try again.') }
    finally { setScanning(false) }
  }

  const uploadImage = (file?: File) => {
    if (!file) return
    if (!file.type.startsWith('image/')) { setScanMessage('Please choose an image file.'); return }
    const reader = new FileReader()
    reader.onload = () => addPhoto(String(reader.result))
    reader.readAsDataURL(file)
  }

  const saveEdited = async () => {
    if (!editing || !editedPreview) return
    const updated = { ...editing, dataUrl: editedPreview, adjustments }
    await savePhoto(updated); await refreshPhotos(); setEditing(updated)
    setScanMessage('Your edit has been saved.')
  }

  const exportImage = () => {
    if (!editedPreview) return
    const a = document.createElement('a')
    a.href = editedPreview; a.download = `${editing?.name || 'framed-photo'}-edited.jpg`; a.click()
  }

  const openEditor = (photo: Photo) => {
    setEditing(photo); setAdjustments(photo.adjustments || DEFAULT_ADJUSTMENTS); setTab('develop')
  }

  const toggleFavorite = async (photo: Photo) => {
    await savePhoto({ ...photo, favorite: !photo.favorite }); refreshPhotos()
  }

  const active = guides[activeGuide]
  const setAdjustment = (key: keyof Adjustments, value: number|string) => setAdjustments(prev => ({ ...prev, [key]: value } as Adjustments))

  return (
    <main className="app-shell">
      <header className="topbar">
        <button className="wordmark" onClick={() => { setTab('scan'); setEditing(null) }} aria-label="Framed home">
          <span className="brand-mark"><Aperture size={19}/></span><span>FRAMED</span>
        </button>
        <div className="top-actions">
          <span className="free-label">FREE / OPEN</span>
          <button className="icon-btn" onClick={() => setShowInfo(true)} aria-label="About Framed"><Info size={18}/></button>
        </div>
      </header>

      {tab === 'scan' && (
        <section className="scan-screen">
          <div className="section-heading">
            <div><p className="eyebrow">THE VIEWFINDER</p><h1>Find the shot.</h1></div>
            <button className={`icon-btn ${grid?'selected':''}`} onClick={() => setGrid(!grid)} aria-label="Toggle grid"><Grid2X2 size={18}/></button>
          </div>
          <div className="viewfinder">
            {streaming ? <video ref={videoRef} className="camera-feed" playsInline muted autoPlay /> :
              <div className="camera-placeholder"><CameraOff size={32}/><span>Camera preview</span></div>}
            {grid && <div className="thirds-grid"><i/><i/><i/><i/></div>}
            {active && <div className="composition-overlay">
              <div className="suggested-frame" style={{left:`${active.frame.x*100}%`,top:`${active.frame.y*100}%`,width:`${active.frame.w*100}%`,height:`${active.frame.h*100}%`}}/>
              <div className="subject-dot" style={{left:`${active.subject.x*100}%`,top:`${active.subject.y*100}%`}}/>
              <div className="horizon-line" style={{top:`${active.horizon*100}%`}}/>
            </div>}
            <div className="viewfinder-top"><span className="live-dot"/>{streaming ? 'LIVE VIEW' : 'CAMERA OFF'}<span className="viewfinder-spacer"/><span>PHOTO</span></div>
            {cameraError && <div className="camera-error">{cameraError}</div>}
            {active && <div className="guide-chip"><Sparkles size={13}/>{active.technique}</div>}
          </div>
          {scanMessage && <p className="status-message">{scanMessage}</p>}
          {active && <div className="guide-card">
            <div className="guide-card-top"><div><p className="eyebrow">COMPOSITION {activeGuide+1} / {guides.length}</p><h2>{active.title}</h2></div>
              <div className="guide-arrows"><button className="round-btn" onClick={() => setActiveGuide((activeGuide+guides.length-1)%guides.length)}><ChevronLeft size={17}/></button><button className="round-btn" onClick={() => setActiveGuide((activeGuide+1)%guides.length)}><ChevronRight size={17}/></button></div>
            </div>
            <p className="muted">{active.subtitle}</p>
            <div className="technique-row"><span>{active.technique}</span><span>{active.score}</span></div>
            <ul className="instruction-list">{active.instructions.slice(0,3).map((s,i)=><li key={i}>{s}</li>)}</ul>
            <button className="text-button" onClick={() => setGuides([])}>Dismiss suggestions <X size={14}/></button>
          </div>}
          <div className="camera-controls">
            <button className="capture-side" onClick={() => uploadRef.current?.click()} aria-label="Upload photo"><ImagePlus size={21}/><span>UPLOAD</span></button>
            <button className="shutter" onClick={capture} disabled={!cameraReady}><span/></button>
            <button className="scan-button" onClick={runScan} disabled={!cameraReady || scanning}>
              {scanning ? <LoaderCircle className="spin" size={18}/> : <Scan size={18}/>}<span>{scanning?'SCANNING':'AI SCAN'}</span>
            </button>
          </div>
          <div className="camera-secondary">
            <button onClick={() => { setFacing(facing==='environment'?'user':'environment'); setGuides([]) }}><SwitchCamera size={16}/> FLIP</button>
            <button onClick={() => setGrid(!grid)}><Grid2X2 size={16}/> GRID</button>
            <button onClick={toggleTorch}><Flashlight size={16}/> {torch ? 'FLASH ON' : 'FLASH'}</button>
          </div>
          <input ref={uploadRef} hidden type="file" accept="image/*" onChange={e => uploadImage(e.target.files?.[0])}/>
        </section>
      )}

      {tab === 'develop' && (
        <section className="develop-screen">
          <div className="section-heading">
            <div><p className="eyebrow">DARKROOM / 01</p><h1>Develop.</h1></div>
            {editing && <button className="icon-btn" onClick={() => setEditing(null)} aria-label="Close editor"><X size={18}/></button>}
          </div>
          {!editing ? <div className="empty-editor">
            <div className="empty-icon"><Aperture size={34}/></div><h2>Every frame has a story.</h2><p>Choose a photograph from your gallery or capture a new one to begin developing.</p>
            <button className="primary-button" onClick={() => setTab('gallery')}>OPEN GALLERY <ChevronRight size={16}/></button>
            <button className="secondary-button" onClick={() => setTab('scan')}>OPEN CAMERA</button>
          </div> : <>
            <div className="editor-preview">
              <img ref={previewRef} src={editedPreview || editing.originalUrl} alt="Editing preview"/>
              <span className="preview-tag">PREVIEW</span>
            </div>
            <div className="editor-toolbar">
              <button onClick={() => setAdjustments(DEFAULT_ADJUSTMENTS)}><RotateCcw size={15}/> RESET</button>
              <button onClick={exportImage}><Download size={15}/> EXPORT</button>
              <button className="save-edit" onClick={saveEdited}>SAVE EDIT</button>
            </div>
            <div className="preset-section">
              <div className="subheading"><span>FILM STOCK</span><span className="muted">{adjustments.preset}</span></div>
              <div className="preset-strip">{PRESETS.map(p=><button key={p.name} className={`preset ${adjustments.preset===p.name?'active':''}`} onClick={() => setAdjustment('preset',p.name)}><span className={`preset-swatch swatch-${p.name.toLowerCase().replaceAll(' ','-')}`}/><b>{p.name}</b><small>{p.hint}</small></button>)}</div>
            </div>
            <div className="adjustments">
              <div className="subheading"><span>ADJUSTMENTS</span><span className="muted">FINE TUNE</span></div>
              {([
                ['exposure','Exposure',-100,100],['contrast','Contrast',-100,100],
                ['saturation','Saturation',-100,100],['warmth','Warmth',-100,100],
                ['fade','Fade',0,100],['grain','Grain',0,100],['vignette','Vignette',0,100]
              ] as const).map(([key,label,min,max])=><label className="slider-row" key={key}>
                <span>{label}</span><input type="range" min={min} max={max} value={adjustments[key]} onChange={e => setAdjustment(key,Number(e.target.value))}/><output>{adjustments[key]}</output>
              </label>)}
            </div>
          </>}
        </section>
      )}

      {tab === 'gallery' && (
        <section className="gallery-screen">
          <div className="section-heading"><div><p className="eyebrow">YOUR CONTACT SHEET</p><h1>Gallery.</h1></div><span className="photo-count">{photos.length.toString().padStart(2,'0')} FRAMES</span></div>
          {photos.length === 0 ? <div className="empty-gallery"><Images size={38}/><h2>Nothing developed yet.</h2><p>Your photographs stay on this device. Capture a frame or import an image to start your library.</p><button className="primary-button" onClick={() => setTab('scan')}>MAKE YOUR FIRST FRAME</button></div> :
            <div className="photo-grid">{photos.map(photo=><article className="photo-tile" key={photo.id}>
              <button className="photo-open" onClick={() => openEditor(photo)}><img src={photo.dataUrl} alt={photo.name}/></button>
              <div className="tile-meta"><span>{new Date(photo.createdAt).toLocaleDateString()}</span><div><button onClick={() => toggleFavorite(photo)} aria-label="Favorite"><Heart size={15} fill={photo.favorite?'currentColor':'none'}/></button><button onClick={async()=>{if(confirm('Delete this photograph from this device?')){await deletePhoto(photo.id);refreshPhotos()}}} aria-label="Delete"><Trash2 size={15}/></button></div></div>
            </article>)}</div>}
          <button className="import-button" onClick={() => fileRef.current?.click()}><Upload size={17}/> IMPORT PHOTOGRAPH</button>
          <input ref={fileRef} hidden type="file" accept="image/*" onChange={e => uploadImage(e.target.files?.[0])}/>
        </section>
      )}

      {tab === 'settings' && (
        <section className="settings-screen">
          <div className="section-heading"><div><p className="eyebrow">PREFERENCES</p><h1>Settings.</h1></div><Settings2 size={22}/></div>
          <div className="settings-card"><div className="settings-brand"><Aperture size={26}/><div><b>FRAMED</b><small>Photography, considered.</small></div></div><p>Free, private and open. Your photos stay in your browser unless you choose to export them.</p><span className="version-pill">VERSION 1.0.0 · NO ACCOUNT · NO API KEY</span></div>
          <div className="settings-group"><p className="eyebrow">CAMERA</p><button className="setting-row" onClick={() => setGrid(!grid)}><span><Grid2X2 size={17}/> Composition grid</span><b>{grid?'ON':'OFF'}</b></button></div>
          <div className="settings-group"><p className="eyebrow">INSTALLATION</p><button className="setting-row" onClick={async()=>{if(installPrompt){await installPrompt.prompt();setInstallPrompt(null)}else setScanMessage(isInstalled?'Framed is already installed.':'Use your browser menu and choose Add to Home Screen / Install app.')}}><span><Download size={17}/> Install Framed</span><ChevronRight size={17}/></button></div>
          <div className="settings-group"><p className="eyebrow">LOCAL DATA</p><button className="setting-row danger-row" onClick={async()=>{if(confirm('Permanently delete all photographs stored by Framed on this device?')){await clearPhotos();refreshPhotos()}}}><span><Trash2 size={17}/> Clear local gallery</span><ChevronRight size={17}/></button></div>
          <div className="privacy-note"><Info size={17}/><p><b>Your privacy matters.</b><br/>Framed does not upload your photographs. Composition analysis and editing run locally in your browser. The PWA shell may be cached for offline use.</p></div>
        </section>
      )}

      <nav className="bottom-nav">
        {([
          ['scan',Scan,'SCAN'],['develop',Aperture,'DEVELOP'],['gallery',Images,'GALLERY'],['settings',SlidersHorizontal,'SETTINGS']
        ] as const).map(([id,Icon,label])=><button key={id} className={tab===id?'nav-item active':'nav-item'} onClick={() => {setTab(id);if(id!=='develop')setEditing(null)}}><Icon size={19} strokeWidth={tab===id?2.2:1.6}/><span>{label}</span></button>)}
      </nav>

      {showInfo && <div className="modal-backdrop" onClick={() => setShowInfo(false)}><div className="info-modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={() => setShowInfo(false)}><X size={18}/></button><Aperture size={30}/><p className="eyebrow">ABOUT THIS PROJECT</p><h2>Photography, considered.</h2><p>Framed is a free, open-source photography companion. Its composition assistant uses on-device image analysis heuristics. It does not call a paid AI API.</p><p className="muted">No account. No subscription. No photo uploads.</p><button className="primary-button" onClick={() => setShowInfo(false)}>GOT IT</button></div></div>}
    </main>
  )
}

export default App
