import { useEffect, useRef, useState } from 'react'

export interface UserProfileData {
  name: string
  email: string
  studyProgram: string
  avatarUrl?: string
}

export const DEFAULT_USER_PROFILE: UserProfileData = {
  name: 'Rizma Indra Pramudya',
  email: 'rizma@unesa.ac.id',
  studyProgram: 'S1 Teknik Informatika',
}

/** Extract up to two uppercase initials from a full name. */
export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return 'SK'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

/** Crop any image source to a square 480x480 JPEG data URL for safe localStorage storage. */
function cropSourceToAvatarDataUrl(
  source: CanvasImageSource,
  srcWidth: number,
  srcHeight: number,
  mirrorHorizontal = false,
): string {
  const outputSize = 480
  const canvas = document.createElement('canvas')
  canvas.width = outputSize
  canvas.height = outputSize
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  const side = Math.min(srcWidth, srcHeight)
  const sx = (srcWidth - side) / 2
  const sy = (srcHeight - side) / 2

  ctx.save()
  if (mirrorHorizontal) {
    ctx.translate(outputSize, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(source, sx, sy, side, side, 0, 0, outputSize, outputSize)
  ctx.restore()

  return canvas.toDataURL('image/jpeg', 0.86)
}

/** Load and resize an uploaded image File into a compressed square data URL. */
export function readImageFileAsAvatarDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      try {
        const dataUrl = cropSourceToAvatarDataUrl(img, img.naturalWidth, img.naturalHeight)
        URL.revokeObjectURL(objectUrl)
        if (!dataUrl) {
          reject(new Error('Gagal memproses gambar.'))
          return
        }
        resolve(dataUrl)
      } catch (err) {
        URL.revokeObjectURL(objectUrl)
        reject(err)
      }
    }
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('File bukan gambar yang valid.'))
    }
    img.src = objectUrl
  })
}

function CameraIconSvg({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z" />
      <circle cx="12" cy="13" r="3" />
    </svg>
  )
}

function UploadIconSvg({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  )
}

/** Circular avatar display with optional click trigger and Wine camera badge. */
export function CircularAvatar({
  name,
  avatarUrl,
  variant = 'profile',
  onEditClick,
  ariaLabel,
}: {
  name: string
  avatarUrl?: string
  variant?: 'profile' | 'edit'
  onEditClick?: () => void
  ariaLabel?: string
}) {
  const initials = getInitials(name)
  const content = avatarUrl ? (
    <img src={avatarUrl} alt={name} className="avatar-photo-img" />
  ) : (
    <span>{initials}</span>
  )

  if (!onEditClick) {
    return (
      <div className={variant === 'profile' ? 'profile-avatar' : 'edit-avatar-circle'}>
        {content}
      </div>
    )
  }

  return (
    <button
      type="button"
      className={`avatar-picker-trigger ${variant === 'profile' ? 'profile-avatar' : 'edit-avatar-circle'}`}
      onClick={onEditClick}
      aria-label={ariaLabel || 'Ganti foto profil'}
    >
      <div className="avatar-circle-inner">{content}</div>
      <span className="avatar-cam-badge" aria-hidden="true">
        <CameraIconSvg size={13} />
      </span>
    </button>
  )
}

/** Modal sheet inside the phone frame to capture from webcam or upload from laptop and save. */
export function ProfilePhotoModal({
  open,
  name,
  currentAvatarUrl,
  lang,
  onClose,
  onSave,
}: {
  open: boolean
  name: string
  currentAvatarUrl?: string
  lang: 'id' | 'en'
  onClose: () => void
  onSave: (nextAvatarUrl: string | undefined) => void
}) {
  const isEn = lang === 'en'
  const [draftUrl, setDraftUrl] = useState<string | undefined>(currentAvatarUrl)
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraLoading, setCameraLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setCameraActive(false)
    setCameraLoading(false)
  }

  useEffect(() => {
    if (open) {
      setDraftUrl(currentAvatarUrl)
      setErrorMsg('')
    } else {
      stopCamera()
    }
    return () => stopCamera()
  }, [open, currentAvatarUrl])

  useEffect(() => {
    if (!cameraActive || !streamRef.current || !videoRef.current) return
    videoRef.current.srcObject = streamRef.current
    videoRef.current.play().catch(() => undefined)
  }, [cameraActive])

  if (!open) return null

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        isEn
          ? 'Camera is not supported in this browser.'
          : 'Browser ini tidak mendukung akses kamera.',
      )
      return
    }
    setErrorMsg('')
    setCameraLoading(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false,
      })
      streamRef.current = stream
      setCameraActive(true)
      setCameraLoading(false)
    } catch {
      setCameraLoading(false)
      setErrorMsg(
        isEn
          ? 'Camera permission denied or camera unavailable.'
          : 'Izin kamera ditolak atau webcam tidak tersedia.',
      )
    }
  }

  const capturePhoto = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) return
    const dataUrl = cropSourceToAvatarDataUrl(video, video.videoWidth, video.videoHeight, true)
    if (dataUrl) {
      setDraftUrl(dataUrl)
      stopCamera()
    }
  }

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setErrorMsg('')
    stopCamera()
    try {
      const dataUrl = await readImageFileAsAvatarDataUrl(file)
      setDraftUrl(dataUrl)
    } catch {
      setErrorMsg(
        isEn
          ? 'Failed to read image file from device.'
          : 'Gagal membaca file gambar dari perangkat.',
      )
    }
  }

  const handleSaveClick = () => {
    stopCamera()
    onSave(draftUrl)
  }

  const handleClose = () => {
    stopCamera()
    onClose()
  }

  return (
    <div className="photo-modal-backdrop" role="dialog" aria-modal="true" aria-label={isEn ? 'Change profile photo' : 'Ganti foto profil'}>
      <div className="photo-modal-card">
        <div className="photo-modal-head">
          <div>
            <span>{isEn ? 'PROFILE PHOTO' : 'FOTO PROFIL'}</span>
            <h3>{isEn ? 'Update circular avatar' : 'Ganti foto profil'}</h3>
          </div>
          <button type="button" className="photo-modal-close" onClick={handleClose} aria-label={isEn ? 'Close' : 'Tutup'}>
            ✕
          </button>
        </div>

        <div className="photo-modal-preview">
          {cameraActive ? (
            <div className="photo-cam-frame">
              <video ref={videoRef} autoPlay playsInline muted />
              <span className="photo-cam-ring" aria-hidden="true" />
            </div>
          ) : (
            <div className="photo-preview-circle">
              {draftUrl ? (
                <img src={draftUrl} alt={name} className="avatar-photo-img" />
              ) : (
                <span>{getInitials(name)}</span>
              )}
            </div>
          )}
        </div>

        {errorMsg && <p className="photo-modal-error">{errorMsg}</p>}

        {cameraActive ? (
          <div className="photo-modal-actions">
            <button type="button" className="photo-btn-primary" onClick={capturePhoto}>
              <CameraIconSvg size={15} /> {isEn ? 'Capture Photo' : 'Ambil Foto'}
            </button>
            <button type="button" className="photo-btn-secondary" onClick={stopCamera}>
              {isEn ? 'Cancel Camera' : 'Batal Kamera'}
            </button>
          </div>
        ) : (
          <div className="photo-source-grid">
            <button type="button" className="photo-source-btn" onClick={startCamera} disabled={cameraLoading}>
              <CameraIconSvg size={16} />
              <span>{cameraLoading ? (isEn ? 'Opening...' : 'Membuka...') : isEn ? 'Take Photo' : 'Kamera Langsung'}</span>
            </button>
            <button
              type="button"
              className="photo-source-btn"
              onClick={() => fileInputRef.current?.click()}
            >
              <UploadIconSvg size={16} />
              <span>{isEn ? 'Upload Laptop' : 'Unggah Laptop'}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="photo-hidden-input"
              onChange={handleFileChange}
            />
          </div>
        )}

        <div className="photo-modal-footer">
          {draftUrl && !cameraActive && (
            <button
              type="button"
              className="photo-btn-remove"
              onClick={() => setDraftUrl(undefined)}
            >
              {isEn ? 'Remove Photo' : 'Hapus Foto'}
            </button>
          )}
          <button
            type="button"
            className="main-button photo-save-btn"
            onClick={handleSaveClick}
            disabled={cameraActive}
          >
            {isEn ? 'Save Photo' : 'Simpan Foto'}
          </button>
        </div>
      </div>
    </div>
  )
}
