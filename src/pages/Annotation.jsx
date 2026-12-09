import { supabase, getImageUrl } from '../supabase'
import { useState, useRef, useEffect } from 'react'
import { MATRIX_DATA } from '../matrixData'

function sortByAngle(points) {
  if (points.length < 2) return points
  const cx = points.reduce((s, p) => s + p.x, 0) / points.length
  const cy = points.reduce((s, p) => s + p.y, 0) / points.length
  return [...points].sort((a, b) =>
    Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx)
  )
}

function dataUrlToBlob(dataUrl) {
  const arr = dataUrl.split(',')
  const mime = arr[0].match(/:(.*?);/)[1]
  const bstr = atob(arr[1])
  let n = bstr.length
  const u8arr = new Uint8Array(n)
  while (n--) u8arr[n] = bstr.charCodeAt(n)
  return new Blob([u8arr], { type: mime })
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    if (!src.startsWith('data:')) img.crossOrigin = 'anonymous'
    img.src = src
  })
}

function applyCalibrationToImg(img, calibration) {
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth
  canvas.height = img.naturalHeight
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(img, 0, 0)
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const data = imageData.data
  const { redGain, greenGain, blueGain, saturation, brightness, contrast } = calibration || {
    redGain: 0, greenGain: 0, blueGain: 0,
    saturation: 100, brightness: 100, contrast: 100
  }
  for (let i = 0; i < data.length; i += 4) {
    let r = data[i], g = data[i + 1], b = data[i + 2]
    r = r * (brightness / 100)
    g = g * (brightness / 100)
    b = b * (brightness / 100)
    const factor = contrast / 100
    r = (r - 128) * factor + 128
    g = (g - 128) * factor + 128
    b = (b - 128) * factor + 128
    const avg = (r + g + b) / 3
    const sat = saturation / 100
    r = avg + (r - avg) * sat
    g = avg + (g - avg) * sat
    b = avg + (b - avg) * sat
    r = Math.min(255, Math.max(0, Math.round(r + redGain)))
    g = Math.min(255, Math.max(0, Math.round(g + greenGain)))
    b = Math.min(255, Math.max(0, Math.round(b + blueGain)))
    data[i] = r; data[i + 1] = g; data[i + 2] = b
  }
  ctx.putImageData(imageData, 0, 0)
  return canvas.toDataURL('image/png')
}

async function uploadImage(fileName, dataUrl) {
  const blob = dataUrlToBlob(dataUrl)
  const { error } = await supabase.storage
    .from('marked-images')
    .upload(fileName, blob, { upsert: true, contentType: 'image/png' })
  if (error) throw new Error(`Upload failed for ${fileName}: ${error.message}`)
}

// Shared helper: given a container rect and original image dimensions,
// compute the actual displayed image rect (accounting for objectFit:contain)
function getContainRect(rect, imgW, imgH) {
  const containerW = rect.width
  const containerH = rect.height
  const containerRatio = containerW / containerH
  const imgRatio = imgW / imgH
  let displayW, displayH
  if (imgRatio > containerRatio) {
    displayW = containerW
    displayH = containerW / imgRatio
  } else {
    displayH = containerH
    displayW = containerH * imgRatio
  }
  const offsetX = (containerW - displayW) / 2
  const offsetY = (containerH - displayH) / 2
  return { displayW, displayH, offsetX, offsetY }
}

function Annotation({ user, onLogout, calibration, onRecalibrate, initialImageIndex, evaluationId, onDone }) {
  const [imageIndex] = useState(initialImageIndex ?? 0)
  const [points, setPoints] = useState([])
  const [markSide, setMarkSide] = useState('above')
  const [opacity, setOpacity] = useState(55)
  const [currentImage, setCurrentImage] = useState(null)
  const [calibratedImage, setCalibratedImage] = useState(null)
  const [originalImgEl, setOriginalImgEl] = useState(null)
  const [imageError, setImageError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loadedAnnotation, setLoadedAnnotation] = useState(null)
  const [draggingIndex, setDraggingIndex] = useState(null)
  const [hoverPos, setHoverPos] = useState(null)
  const [windowWidth, setWindowWidth] = useState(window.innerWidth)
  const matrixRef = useRef(null)
  const overlayRef = useRef(null)
  const tempCanvasRef = useRef(null)
  const tempCtxRef = useRef(null)

  const CARD_W = windowWidth - 48
  const IMAGE_W = Math.round(CARD_W * 0.43)
  const IMAGE_H = Math.round(IMAGE_W * 0.5)
  const TOTAL_IMAGE_H = IMAGE_H * 2 + 32
  const CANVAS_W = Math.round(CARD_W * 0.45)
  const CANVAS_H = Math.min(TOTAL_IMAGE_H, Math.round(CANVAS_W * 0.75))

  useEffect(() => {
    const url = getImageUrl(imageIndex)
    setCurrentImage(url)
    setCalibratedImage(null)
    setOriginalImgEl(null)
    setImageError(false)
    setPoints([])
    setLoadedAnnotation(null)
    tempCanvasRef.current = null
    tempCtxRef.current = null

    async function loadAnnotation() {
      try {
        const { data, error } = await supabase
          .from('annotations')
          .select('*')
          .eq('image_index', imageIndex)
          .eq('user_name', user)
          .order('updated_at', { ascending: false })
          .limit(1)
          .single()
        if (data && !error) {
          const { x_min, x_max, y_min, y_max } = MATRIX_DATA
          const canvasPoints = data.points.map(p => ({
            x: (p.redness - x_min) / (x_max - x_min) * CANVAS_W,
            y: (y_max - p.darkness) / (y_max - y_min) * CANVAS_H,
          }))
          setPoints(canvasPoints)
          setMarkSide(data.mark_side)
          setOpacity(data.opacity)
          setLoadedAnnotation(data)
        }
      } catch {
        // No saved annotation yet
      }
    }
    loadAnnotation()
  }, [imageIndex, user])

  useEffect(() => {
    if (loadedAnnotation && loadedAnnotation.points && loadedAnnotation.points.length > 0) {
      const { x_min, x_max, y_min, y_max } = MATRIX_DATA
      const canvasPoints = loadedAnnotation.points.map(p => ({
        x: (p.redness - x_min) / (x_max - x_min) * CANVAS_W,
        y: (y_max - p.darkness) / (y_max - y_min) * CANVAS_H,
      }))
      setPoints(canvasPoints)
    }
  }, [CANVAS_W, CANVAS_H])

  useEffect(() => {
    if (!currentImage || imageError) return
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      setOriginalImgEl(img)
      setCalibratedImage(applyCalibrationToImg(img, calibration))
      // Pre-build temp canvas once for fast hover reads
      const tc = document.createElement('canvas')
      tc.width = img.naturalWidth
      tc.height = img.naturalHeight
      const tctx = tc.getContext('2d', { willReadFrequently: true })
      tctx.drawImage(img, 0, 0)
      tempCanvasRef.current = tc
      tempCtxRef.current = tctx
    }
    img.onerror = () => setImageError(true)
    img.src = currentImage
  }, [currentImage, calibration, imageError])

  useEffect(() => {
    const handleResize = () => setWindowWidth(window.innerWidth)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  useEffect(() => {
    const canvas = matrixRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const { rows, cols, data } = MATRIX_DATA
    const cellW = CANVAS_W / cols
    const cellH = CANVAS_H / rows
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        ctx.fillStyle = data[r][c]
        ctx.fillRect(Math.floor(c * cellW), Math.floor(r * cellH), Math.ceil(cellW) + 1, Math.ceil(cellH) + 1)
      }
    }
  }, [CANVAS_W, CANVAS_H])

  useEffect(() => {
    const canvas = overlayRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H)

    if (points.length > 1) {
      const hull = sortByAngle(points)
      if (markSide === 'above') {
        ctx.save()
        ctx.beginPath()
        ctx.moveTo(hull[0].x, hull[0].y)
        for (let i = 1; i < hull.length; i++) ctx.lineTo(hull[i].x, hull[i].y)
        ctx.closePath()
        ctx.fillStyle = `rgba(50,150,50,${opacity / 100})`
        ctx.fill()
        ctx.restore()
      } else {
        ctx.save()
        ctx.fillStyle = `rgba(50,150,50,${opacity / 100})`
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H)
        ctx.globalCompositeOperation = 'destination-out'
        ctx.beginPath()
        ctx.moveTo(hull[0].x, hull[0].y)
        for (let i = 1; i < hull.length; i++) ctx.lineTo(hull[i].x, hull[i].y)
        ctx.closePath()
        ctx.fillStyle = 'rgba(0,0,0,1)'
        ctx.fill()
        ctx.restore()
      }
      ctx.beginPath()
      ctx.moveTo(hull[0].x, hull[0].y)
      for (let i = 1; i < hull.length; i++) ctx.lineTo(hull[i].x, hull[i].y)
      ctx.closePath()
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 2
      ctx.stroke()
    }

    points.forEach((p, i) => {
      ctx.beginPath()
      ctx.arc(p.x, p.y, 12, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(0,0,0,0.85)'
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 11px sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(i + 1), p.x, p.y)
    })

    if (hoverPos) {
      const { cx, cy, r, g, b, redness, darkness, outOfRange } = hoverPos
      const clampedCx = Math.max(0, Math.min(CANVAS_W, cx))
      const clampedCy = Math.max(0, Math.min(CANVAS_H, cy))
      ctx.save()
      ctx.setLineDash([4, 3])
      ctx.strokeStyle = outOfRange ? 'rgba(255,255,0,0.9)' : 'rgba(255,255,255,0.9)'
      ctx.lineWidth = 1
      ctx.beginPath(); ctx.moveTo(clampedCx, 0); ctx.lineTo(clampedCx, CANVAS_H); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(0, clampedCy); ctx.lineTo(CANVAS_W, clampedCy); ctx.stroke()
      ctx.setLineDash([])
      ctx.beginPath(); ctx.arc(clampedCx, clampedCy, 7, 0, Math.PI * 2)
      ctx.strokeStyle = outOfRange ? '#ffff00' : '#ffffff'; ctx.lineWidth = 2; ctx.stroke()
      ctx.beginPath(); ctx.arc(clampedCx, clampedCy, 2, 0, Math.PI * 2)
      ctx.fillStyle = outOfRange ? '#ffff00' : '#ffffff'; ctx.fill()
      const tooltipX = clampedCx + 10 > CANVAS_W - 170 ? clampedCx - 170 : clampedCx + 10
      const tooltipY = Math.max(4, clampedCy - 65)
      ctx.fillStyle = outOfRange ? 'rgba(80,60,0,0.85)' : 'rgba(0,0,0,0.78)'
      ctx.beginPath(); ctx.roundRect(tooltipX, tooltipY, 165, 65, 4); ctx.fill()
      ctx.fillStyle = outOfRange ? '#ffff88' : '#ffffff'
      ctx.font = '12px monospace'; ctx.textAlign = 'left'; ctx.textBaseline = 'top'
      ctx.fillText(`RGB: (${r}, ${g}, ${b})`, tooltipX + 8, tooltipY + 8)
      ctx.fillText(`Redness:  ${redness}`, tooltipX + 8, tooltipY + 26)
      ctx.fillText(`Darkness: ${darkness}${outOfRange ? ' ⚠' : ''}`, tooltipX + 8, tooltipY + 44)
      ctx.restore()
    }
  }, [points, markSide, opacity, CANVAS_W, CANVAS_H, hoverPos])

  function getCanvasPos(e) {
    const canvas = overlayRef.current
    const rect = canvas.getBoundingClientRect()
    const x = Math.max(0, Math.min(CANVAS_W, (e.clientX - rect.left) * (CANVAS_W / rect.width)))
    const y = Math.max(0, Math.min(CANVAS_H, (e.clientY - rect.top) * (CANVAS_H / rect.height)))
    return { x, y }
  }

  function handleMouseDown(e) {
    const pos = getCanvasPos(e)
    const hitIndex = points.findIndex(p => Math.hypot(p.x - pos.x, p.y - pos.y) < 16)
    if (hitIndex !== -1) setDraggingIndex(hitIndex)
    else setPoints(prev => [...prev, pos])
  }

  function handleMouseUp() { setDraggingIndex(null) }

  useEffect(() => {
    function handleGlobalMouseUp() { setDraggingIndex(null) }
    function handleGlobalMouseMove(e) {
      if (draggingIndex === null) return
      const canvas = overlayRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const x = Math.max(0, Math.min(CANVAS_W, (e.clientX - rect.left) * (CANVAS_W / rect.width)))
      const y = Math.max(0, Math.min(CANVAS_H, (e.clientY - rect.top) * (CANVAS_H / rect.height)))
      setPoints(prev => prev.map((p, i) => i === draggingIndex ? { x, y } : p))
    }
    window.addEventListener('mouseup', handleGlobalMouseUp)
    window.addEventListener('mousemove', handleGlobalMouseMove)
    return () => {
      window.removeEventListener('mouseup', handleGlobalMouseUp)
      window.removeEventListener('mousemove', handleGlobalMouseMove)
    }
  }, [draggingIndex, CANVAS_W, CANVAS_H])

  // Works for both original-img (<img> element) and marked-img-container (<div>)
  // Both are IMAGE_W x IMAGE_H containers holding the same image content
  function handleImageHover(e, containerId = 'original-img') {
    const tctx = tempCtxRef.current
    const imgEl = originalImgEl
    if (!tctx || !imgEl) return

    const container = document.getElementById(containerId)
    if (!container) return
    const rect = container.getBoundingClientRect()

    // Account for objectFit:contain black bars
    const { displayW, displayH, offsetX, offsetY } = getContainRect(rect, imgEl.naturalWidth, imgEl.naturalHeight)

    const relX = e.clientX - rect.left - offsetX
    const relY = e.clientY - rect.top - offsetY

    if (relX < 0 || relY < 0 || relX > displayW || relY > displayH) {
      setHoverPos(null)
      return
    }

    const px = Math.floor(relX * (imgEl.naturalWidth / displayW))
    const py = Math.floor(relY * (imgEl.naturalHeight / displayH))

    try {
      const pixel = tctx.getImageData(px, py, 1, 1).data
      const r = pixel[0], g = pixel[1], b = pixel[2], a = pixel[3]
      if (a < 10 || (r < 15 && g < 15 && b < 15)) { setHoverPos(null); return }
      const { x_min, x_max, y_min, y_max } = MATRIX_DATA
      const redness = r - g
      const darkness = 255 - r
      const cx = ((redness - x_min) / (x_max - x_min)) * CANVAS_W
      const cy = ((y_max - darkness) / (y_max - y_min)) * CANVAS_H
      const outOfRange = cx < 0 || cx > CANVAS_W || cy < 0 || cy > CANVAS_H
      setHoverPos({ cx, cy, redness, darkness, r, g, b, outOfRange })
    } catch { setHoverPos(null) }
  }

  function handleImageLeave() { setHoverPos(null) }
  function handleClear() { setPoints([]) }

  async function handleSaveNext() {
    if (points.length < 3) {
      alert('Please place at least 3 points to create a polygon.')
      return
    }
    setSaving(true)

    const currentImageIndex = imageIndex
    const currentPoints = [...points]
    const currentMarkSide = markSide
    const currentOpacity = opacity
    const currentImageUrl = currentImage

    try {
      const { x_min, x_max, y_min, y_max } = MATRIX_DATA

      const dataPoints = currentPoints.map(p => ({
        redness:  x_min + (p.x / CANVAS_W) * (x_max - x_min),
        darkness: y_max  - (p.y / CANVAS_H) * (y_max - y_min),
      }))

      const now = new Date()
      const localTime = now.toLocaleString('en-US', {
        timeZone: 'America/Chicago',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
      })

      const { count } = await supabase
        .from('annotations')
        .select('*', { count: 'exact', head: true })
        .eq('image_index', currentImageIndex)
        .eq('user_name', user)
      const version = String((count || 0) + 1).padStart(2, '0')
      const fileBase = `img${currentImageIndex + 1}_${user}_${version}`

      if (evaluationId) {
        await supabase
          .from('evaluations')
          .update({ image_filename: fileBase })
          .eq('id', evaluationId)
      }

      const annotationData = {
        user_name: user,
        image_index: currentImageIndex,
        points: dataPoints,
        mark_side: currentMarkSide,
        opacity: currentOpacity,
        updated_at: now.toISOString(),
        local_time: localTime,
        file_prefix: fileBase,
        red_gain: calibration?.redGain ?? 0,
        green_gain: calibration?.greenGain ?? 0,
        blue_gain: calibration?.blueGain ?? 0,
        saturation: calibration?.saturation ?? 100,
        brightness: calibration?.brightness ?? 100,
        contrast: calibration?.contrast ?? 100,
      }

      const result = await supabase
        .from('annotations')
        .insert(annotationData)
        .select()
        .single()

      if (result.error) {
        alert('Save failed: ' + result.error.message)
        setSaving(false)
        return
      }

      try {
        const origImg = await loadImage(currentImageUrl)
        const W = origImg.naturalWidth
        const H = origImg.naturalHeight

        const calibDataUrl = applyCalibrationToImg(origImg, calibration)
        const calibImg = await loadImage(calibDataUrl)

        const origTempCanvas = document.createElement('canvas')
        origTempCanvas.width = W; origTempCanvas.height = H
        const origTempCtx = origTempCanvas.getContext('2d', { willReadFrequently: true })
        origTempCtx.drawImage(origImg, 0, 0)
        const origData = origTempCtx.getImageData(0, 0, W, H).data

        const hull = sortByAngle(currentPoints)
        const { x_min: xm, x_max: xx, y_min: ym, y_max: yx } = MATRIX_DATA

        function pixelToCanvasCoord(r, g, b) {
          const redness = r - g
          const darkness = 255 - r
          const cx = ((redness - xm) / (xx - xm)) * CANVAS_W
          const cy = ((yx - darkness) / (yx - ym)) * CANVAS_H
          return { cx, cy }
        }

        function pointInPolygon(cx, cy) {
          let inside = false
          for (let i = 0, j = hull.length - 1; i < hull.length; j = i++) {
            const xi = hull[i].x, yi = hull[i].y
            const xj = hull[j].x, yj = hull[j].y
            const intersect = ((yi > cy) !== (yj > cy)) &&
              (cx < (xj - xi) * (cy - yi) / (yj - yi) + xi)
            if (intersect) inside = !inside
          }
          return inside
        }

        const markedPixels = new Uint8Array(W * H)
        for (let py = 0; py < H; py++) {
          for (let px = 0; px < W; px++) {
            const idx = (py * W + px) * 4
            const r = origData[idx], g = origData[idx+1], b = origData[idx+2], a = origData[idx+3]
            if (a < 10 || (r < 15 && g < 15 && b < 15)) continue
            const { cx, cy } = pixelToCanvasCoord(r, g, b)
            const inside = pointInPolygon(cx, cy)
            markedPixels[py * W + px] = (currentMarkSide === 'above' ? inside : !inside) ? 1 : 0
          }
        }

        function applyGreenMask(sourceImg) {
          const c = document.createElement('canvas')
          c.width = W; c.height = H
          const ctx2 = c.getContext('2d')
          ctx2.drawImage(sourceImg, 0, 0)
          const imgData = ctx2.getImageData(0, 0, W, H)
          const data = imgData.data
          const alpha = currentOpacity / 100
          for (let py = 0; py < H; py++) {
            for (let px = 0; px < W; px++) {
              if (!markedPixels[py * W + px]) continue
              const idx = (py * W + px) * 4
              data[idx]     = Math.round(data[idx]     * (1 - alpha))
              data[idx + 1] = Math.round(data[idx + 1] * (1 - alpha) + 200 * alpha)
              data[idx + 2] = Math.round(data[idx + 2] * (1 - alpha))
            }
          }
          ctx2.putImageData(imgData, 0, 0)
          return c.toDataURL('image/png')
        }

        function applyBinaryMask(sourceImg) {
          const c = document.createElement('canvas')
          c.width = W; c.height = H
          const ctx2 = c.getContext('2d')
          ctx2.drawImage(sourceImg, 0, 0)
          const imgData = ctx2.getImageData(0, 0, W, H)
          const data = imgData.data
          for (let py = 0; py < H; py++) {
            for (let px = 0; px < W; px++) {
              const idx = (py * W + px) * 4
              const a = data[idx + 3]
              if (a < 10 || (data[idx] < 15 && data[idx+1] < 15 && data[idx+2] < 15)) {
                data[idx] = 0; data[idx+1] = 0; data[idx+2] = 0; continue
              }
              if (markedPixels[py * W + px]) {
                data[idx] = 255; data[idx+1] = 255; data[idx+2] = 255
              } else {
                data[idx] = 0; data[idx+1] = 0; data[idx+2] = 0
              }
            }
          }
          ctx2.putImageData(imgData, 0, 0)
          return c.toDataURL('image/png')
        }

        const origDataUrl = (() => {
          const c = document.createElement('canvas')
          c.width = W; c.height = H
          c.getContext('2d').drawImage(origImg, 0, 0)
          return c.toDataURL('image/png')
        })()

        await uploadImage(`${fileBase}_original.png`, origDataUrl)
        await uploadImage(`${fileBase}_original_masked.png`, applyGreenMask(origImg))
        await uploadImage(`${fileBase}_binary.png`, applyBinaryMask(origImg))
        await uploadImage(`${fileBase}_calibrated.png`, calibDataUrl)
        await uploadImage(`${fileBase}_calibrated_masked.png`, applyGreenMask(calibImg))

      } catch (imgErr) {
        alert('Image processing error: ' + imgErr.message)
      }

      setLoadedAnnotation(result.data)
      alert(`Image ${currentImageIndex + 1} saved successfully!`)
      setPoints([])
      onDone(currentImageIndex)

    } catch (err) {
      alert('Error saving: ' + err.message)
    }
    setSaving(false)
  }

  const { x_min, x_max, y_min, y_max } = MATRIX_DATA
  const xTicks = [0, 40, 80, 120].filter(v => v >= x_min - 5 && v <= x_max + 5)
  const yTicks = [40, 80, 120, 160].filter(v => v >= y_min - 5 && v <= y_max + 5)

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f0efeb', fontFamily: 'sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 32px', backgroundColor: '#fff', borderBottom: '1px solid #ddd' }}>
        <h1 style={{ fontSize: '22px', fontWeight: 'bold', margin: 0 }}>Meat Color Analyzer</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ fontSize: '16px', color: '#444' }}>{user}</span>
          <button onClick={() => onDone(imageIndex)} style={{ padding: '10px 20px', border: '1px solid #888', borderRadius: '6px', backgroundColor: '#fff', cursor: 'pointer', fontWeight: 'bold', fontSize: '16px' }}>← Back</button>
          <button onClick={onRecalibrate} style={{ padding: '10px 20px', border: '1px solid #2d6a4f', borderRadius: '6px', backgroundColor: '#fff', cursor: 'pointer', fontWeight: 'bold', fontSize: '16px', color: '#2d6a4f' }}>Recalibrate</button>
          <button onClick={onLogout} style={{ padding: '10px 20px', border: '1px solid #ccc', borderRadius: '6px', backgroundColor: '#fff', cursor: 'pointer', fontWeight: 'bold', fontSize: '16px' }}>Logout</button>
        </div>
      </div>

      <div style={{ margin: '24px', backgroundColor: '#fff', borderRadius: '12px', padding: '24px', border: '1px solid #ddd' }}>
        <h2 style={{ fontSize: '18px', fontWeight: 'bold', margin: '0 0 8px 0' }}>
          Step 3. Discoloration Annotation — Image {imageIndex + 1}
        </h2>
        <p style={{ fontSize: '16px', margin: '0 0 16px 0' }}>
          <strong>{loadedAnnotation ? '✓ Previously saved — save again to create a new version' : 'Not saved yet'}</strong>
        </p>

        <div style={{ display: 'flex', gap: '24px', alignItems: 'flex-start' }}>
          <div style={{ flexShrink: 0, width: `${IMAGE_W}px`, display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <p style={{ fontSize: '16px', fontWeight: 'bold', margin: '0 0 4px 0' }}>Original</p>
            <div
              id="original-img"
              style={{ width: `${IMAGE_W}px`, height: `${IMAGE_H}px`, backgroundColor: '#111', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', cursor: calibratedImage && !imageError ? 'crosshair' : 'default' }}
              onMouseMove={e => handleImageHover(e, 'original-img')}
              onMouseLeave={handleImageLeave}
            >
              {imageError
                ? <p style={{ color: '#888', fontSize: '14px', textAlign: 'center', padding: '8px' }}>
                    Image not found.<br/>Upload {imageIndex + 1}.jpg to Supabase.
                  </p>
                : calibratedImage
                  ? <img src={calibratedImage} alt="original"
                      style={{ width: '100%', height: '100%', objectFit: 'contain', pointerEvents: 'none' }} />
                  : <p style={{ color: '#888', fontSize: '16px' }}>Loading...</p>
              }
            </div>

            <p style={{ fontSize: '16px', fontWeight: 'bold', margin: '0 0 4px 0' }}>Marked result</p>
            <div
              id="marked-img-container"
              style={{ width: `${IMAGE_W}px`, height: `${IMAGE_H}px`, backgroundColor: '#111', borderRadius: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', cursor: calibratedImage && originalImgEl && !imageError ? 'crosshair' : 'default' }}
              onMouseMove={e => handleImageHover(e, 'marked-img-container')}
              onMouseLeave={handleImageLeave}
            >
              {calibratedImage && originalImgEl && !imageError
                ? <MarkedImage
                    src={calibratedImage}
                    originalImgEl={originalImgEl}
                    points={points}
                    markSide={markSide}
                    opacity={opacity}
                    canvasW={CANVAS_W}
                    canvasH={CANVAS_H}
                    matrixData={MATRIX_DATA}
                  />
                : <p style={{ color: '#888', fontSize: '16px' }}>Will appear after marking</p>
              }
            </div>
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: '17px', color: '#444', marginBottom: '25px', lineHeight: '1.4' }}>
              Freshness matrix:<br/>
              Move your mouse in the original or marked image to see the color scope to this image.<br/>
              Click to add points in the matrix and drag freely to form polygon as discolored area.<br/>
            </p>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '34px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '10px', height: `${CANVAS_H}px`, flexShrink: 0 }}>
                <span style={{ fontSize: '16px', color: '#555', writingMode: 'vertical-rl', transform: 'rotate(180deg)', whiteSpace: 'nowrap' }}>
                  Darkness: 255 - R
                </span>
              </div>
              <div>
                <div style={{ position: 'relative', width: `${CANVAS_W}px`, height: `${CANVAS_H}px` }}>
                  <canvas ref={matrixRef} width={CANVAS_W} height={CANVAS_H}
                    style={{ position: 'absolute', top: 0, left: 0, borderRadius: '4px' }} />
                  <canvas ref={overlayRef} width={CANVAS_W} height={CANVAS_H}
                    onMouseDown={handleMouseDown} onMouseUp={handleMouseUp}
                    style={{ position: 'absolute', top: 0, left: 0, borderRadius: '4px', border: '1px solid #ccc',
                      cursor: draggingIndex !== null ? 'grabbing' : 'crosshair' }} />
                  {yTicks.map(tick => {
                    const pct = 1 - (tick - y_min) / (y_max - y_min)
                    return (
                      <div key={tick} style={{ position: 'absolute', right: '100%', top: `${pct * 100}%`,
                        transform: 'translateY(-50%)', fontSize: '16px', color: '#555',
                        paddingRight: '4px', whiteSpace: 'nowrap' }}>{tick}</div>
                    )
                  })}
                </div>
                <div style={{ position: 'relative', width: `${CANVAS_W}px`, height: '20px' }}>
                  {xTicks.map(tick => {
                    const pct = (tick - x_min) / (x_max - x_min)
                    return (
                      <div key={tick} style={{ position: 'absolute', left: `${pct * 100}%`,
                        transform: 'translateX(-50%)', fontSize: '16px', color: '#555' }}>{tick}</div>
                    )
                  })}
                </div>
                <div style={{ textAlign: 'center', fontSize: '16px', color: '#555', marginTop: '2px' }}>
                  Redness: R - G
                </div>
              </div>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '16px', padding: '12px 16px', backgroundColor: '#f9f9f9', borderRadius: '8px', border: '1px solid #ddd' }}>
          <p style={{ margin: 0, fontSize: '16px', color: '#555' }}>
            {points.length === 0
              ? 'Click points on the matrix to build the polygon.'
              : `${points.length} point${points.length > 1 ? 's' : ''} set. Marked pixels are ${markSide === 'above' ? 'inside' : 'outside'} the polygon.`}
          </p>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button style={{ padding: '10px 20px', border: '1px solid #ccc', borderRadius: '6px', backgroundColor: '#fff', cursor: 'pointer', fontWeight: 'bold', fontSize: '16px' }}
              onClick={handleClear}>Clear</button>
            <button
              style={{ padding: '10px 20px', border: 'none', borderRadius: '6px', backgroundColor: '#2d6a4f', color: '#fff', cursor: 'pointer', fontWeight: 'bold', fontSize: '16px', opacity: saving ? 0.7 : 1 }}
              onClick={handleSaveNext} disabled={saving}>
              {saving ? 'Saving...' : 'Save and done ✓'}
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '32px', alignItems: 'center', marginTop: '16px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <label style={{ fontSize: '16px' }}>Mark side</label>
            <select style={{ padding: '10px 20px', borderRadius: '6px', border: '1px solid #ccc', fontSize: '16px' }}
              value={markSide} onChange={(e) => setMarkSide(e.target.value)}>
              <option value="above">Inside polygon</option>
              <option value="below">Outside polygon</option>
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <label style={{ fontSize: '16px' }}>Overlay opacity</label>
            <input type="range" min={0} max={100} value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              style={{ width: '180px', accentColor: '#8b2020' }} />
            <span style={{ fontSize: '16px', minWidth: '30px' }}>{opacity}</span>
          </div>
        </div>
      </div>
    </div>
  )
}

function MarkedImage({ src, originalImgEl, points, markSide, opacity, canvasW, canvasH, matrixData }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !originalImgEl) return
    const ctx = canvas.getContext('2d')

    const displayImg = new Image()
    displayImg.crossOrigin = 'anonymous'
    displayImg.onload = () => {
      const W = displayImg.naturalWidth
      const H = displayImg.naturalHeight
      canvas.width = W
      canvas.height = H
      ctx.clearRect(0, 0, W, H)
      ctx.drawImage(displayImg, 0, 0)

      if (points.length < 2) return

      // Use the already-loaded original image element for mask decisions
      const origCanvas = document.createElement('canvas')
      origCanvas.width = W; origCanvas.height = H
      const origCtx = origCanvas.getContext('2d', { willReadFrequently: true })
      origCtx.drawImage(originalImgEl, 0, 0)
      const origData = origCtx.getImageData(0, 0, W, H).data

      const { x_min, x_max, y_min, y_max } = matrixData
      const hull = sortByAngle(points)

      function pointInPolygon(cx, cy) {
        let inside = false
        for (let i = 0, j = hull.length - 1; i < hull.length; j = i++) {
          const xi = hull[i].x, yi = hull[i].y
          const xj = hull[j].x, yj = hull[j].y
          const intersect = ((yi > cy) !== (yj > cy)) &&
            (cx < (xj - xi) * (cy - yi) / (yj - yi) + xi)
          if (intersect) inside = !inside
        }
        return inside
      }

      const imageData = ctx.getImageData(0, 0, W, H)
      const data = imageData.data
      for (let py = 0; py < H; py++) {
        for (let px = 0; px < W; px++) {
          const idx = (py * W + px) * 4
          const r = origData[idx], g = origData[idx+1], b = origData[idx+2], a = origData[idx+3]
          if (a < 10 || (r < 15 && g < 15 && b < 15)) continue
          const redness = r - g
          const darkness = 255 - r
          const cx = ((redness - x_min) / (x_max - x_min)) * canvasW
          const cy = ((y_max - darkness) / (y_max - y_min)) * canvasH
          const inside = pointInPolygon(cx, cy)
          const onMarkedSide = markSide === 'above' ? inside : !inside
          if (onMarkedSide) {
            const alpha = opacity / 100
            data[idx]     = Math.round(data[idx]     * (1 - alpha))
            data[idx + 1] = Math.round(data[idx + 1] * (1 - alpha) + 200 * alpha)
            data[idx + 2] = Math.round(data[idx + 2] * (1 - alpha))
          }
        }
      }
      ctx.putImageData(imageData, 0, 0)
    }
    displayImg.src = src
  }, [src, originalImgEl, points, markSide, opacity])

  return <canvas ref={canvasRef} style={{ width: '100%', height: '100%', objectFit: 'contain', pointerEvents: 'none' }} />
}

export default Annotation