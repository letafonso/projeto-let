import { Canvas, useFrame } from '@react-three/fiber'
import { ContactShadows, Environment, OrbitControls } from '@react-three/drei'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Howl } from 'howler'
import { gsap } from 'gsap'
import {
  AlertCircle, CalendarDays, CarFront, ChevronLeft, ChevronRight, CircleCheck, FileText,
  Gauge, LogOut, Maximize2, Menu, Pause, Play, RotateCcw, RotateCw, Save,
  Search, ShoppingBag, Trash2, Undo2, Redo2, UserRound, Volume2, Wrench,
} from 'lucide-react'
import './App.css'
import './AppExtras.css'

const API = import.meta.env.VITE_API_URL || 'http://localhost:4000'
const slots = ['09:00', '10:30', '13:00', '14:30', '16:00']
const DRAFTS_STORAGE_KEY = 'mecanica-drafts'
const SKETCHFAB_API_URL = 'https://static.sketchfab.com/api/sketchfab-viewer-1.12.1.js'
let sketchfabApiPromise

const colors = [
  { name: 'Preto Brilhante', hex: '#090909', finish: 'Brilhante' },
  { name: 'Preto Fosco', hex: '#171717', finish: 'Fosco' },
  { name: 'Vermelho Sólido', hex: '#d20a18', finish: 'Sólido' },
  { name: 'Vermelho Metálico', hex: '#9d0f1d', finish: 'Metálico' },
  { name: 'Branco Perolizado', hex: '#f1f0eb', finish: 'Perolizado' },
  { name: 'Prata Líquido', hex: '#aeb0b3', finish: 'Metálico' },
  { name: 'Azul Midnight', hex: '#12285a', finish: 'Metálico' },
]

const enginePhotos = {
  Porsche: {
    src: 'https://upload.wikimedia.org/wikipedia/commons/f/f0/1973_Porsche_911_T_Coup%C3%A9_Motor_911-57.jpg',
    title: 'Porsche 911 T · boxer de 6 cilindros · 1973 (referência)',
    credit: 'Thilo Parg / Wikimedia Commons',
    source: 'https://commons.wikimedia.org/wiki/File:1973_Porsche_911_T_Coup%C3%A9_Motor_911-57.jpg',
    license: 'CC BY-SA 3.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
  },
  Audi: {
    src: 'https://upload.wikimedia.org/wikipedia/commons/c/c7/2014_Audi_S6_Avant_C7_Typ_4G_V8_4.0_TFSI_S_tronic_quattro_Facelift_Motorraum.jpg',
    title: 'Audi S6 Avant · V8 4.0 TFSI · 2014 (referência)',
    credit: 'Kickaffe (Mario von Berg) / Wikimedia Commons',
    source: 'https://commons.wikimedia.org/wiki/File:2014_Audi_S6_Avant_C7_Typ_4G_V8_4.0_TFSI_S_tronic_quattro_Facelift_Motorraum.jpg',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  },
  BMW: {
    src: 'https://upload.wikimedia.org/wikipedia/commons/0/03/2018_BMW_M4_CS_Engine.jpg',
    title: 'BMW M4 CS · 2018',
    credit: 'Vauxford / Wikimedia Commons',
    source: 'https://commons.wikimedia.org/wiki/File:2018_BMW_M4_CS_Engine.jpg',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  },
}

function readStoredUser() {
  const raw = localStorage.getItem('mecanica-user')
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    localStorage.removeItem('mecanica-user')
    return null
  }
}

function readStoredDrafts() {
  const raw = localStorage.getItem(DRAFTS_STORAGE_KEY)
  if (!raw) return []
  try {
    const drafts = JSON.parse(raw)
    if (Array.isArray(drafts)) {
      return drafts.filter((draft) => draft
        && typeof draft.id === 'string'
        && typeof draft.vehicleId === 'string'
        && Array.isArray(draft.items)
        && draft.items.every((item) => item && typeof item.id === 'string')
        && draft.paint
        && typeof draft.paint.hex === 'string')
    }
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
  }
  localStorage.removeItem(DRAFTS_STORAGE_KEY)
  return []
}

function writeStoredDrafts(drafts) {
  localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(drafts))
}

function loadSketchfabApi() {
  if (typeof window.Sketchfab === 'function') return Promise.resolve(window.Sketchfab)
  if (!sketchfabApiPromise) {
    sketchfabApiPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = SKETCHFAB_API_URL
      script.async = true
      script.onload = () => {
        if (typeof window.Sketchfab === 'function') {
          resolve(window.Sketchfab)
        } else {
          sketchfabApiPromise = null
          reject(new Error('A API do visualizador Sketchfab não ficou disponível.'))
        }
      }
      script.onerror = () => {
        sketchfabApiPromise = null
        reject(new Error('Não foi possível carregar a API do visualizador Sketchfab.'))
      }
      document.head.appendChild(script)
    })
  }
  return sketchfabApiPromise
}

function paintableMaterial(material) {
  const name = `${material.name || ''} ${material.id || ''}`
  const channelName = ['AlbedoPBR', 'DiffusePBR'].find((name) => {
    const channel = material.channels?.[name]
    return channel && Array.isArray(channel.color)
  })
  return /paint|body|carrosserie|exterior|shell/i.test(name) && channelName
    ? channelName
    : null
}

function paintRgb(hex) {
  const match = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex)
  return match ? match.slice(1).map((value) => parseInt(value, 16) / 255) : [0.1, 0.1, 0.1]
}

function nextLocalDate() {
  const date = new Date()
  date.setDate(date.getDate() + 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function vehicleLabel(vehicle) {
  return [vehicle?.brand?.name, vehicle?.model?.name, vehicle?.year, vehicle?.name].filter(Boolean).join(' ')
}

async function apiRequest(path, options = {}, authToken = null) {
  const headers = { ...(options.body ? { 'Content-Type': 'application/json' } : {}) }
  if (authToken) headers.Authorization = `Bearer ${authToken}`
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { ...headers, ...options.headers },
  })
  const data = response.status === 204 ? null : await response.json()
  if (!response.ok) throw new Error(data?.message || `A API respondeu com status ${response.status}.`)
  return data
}

function ProceduralCar({ paint, finish, wheel }) {
  const group = useRef()
  useFrame((state) => {
    if (group.current) group.current.position.y = Math.sin(state.clock.elapsedTime * 0.8) * 0.012
  })

  const paintRoughness = finish === 'Fosco' ? 0.82 : finish === 'Metálico' || finish === 'Perolizado' ? 0.16 : 0.28
  const metalness = finish === 'Metálico' || finish === 'Perolizado' ? 0.8 : 0.45
  const wheelPositions = [
    [-1.42, 0.48, 1.02], [1.42, 0.48, 1.02],
    [-1.42, 0.48, -1.02], [1.42, 0.48, -1.02],
  ]

  return (
    <group ref={group} rotation={[0, -0.45, 0]} scale={1.12}>
      <mesh position={[0, 0.82, 0]} castShadow>
        <boxGeometry args={[3.45, 0.72, 1.82]} />
        <meshPhysicalMaterial color={paint} metalness={metalness} roughness={paintRoughness} clearcoat={1} clearcoatRoughness={0.08} />
      </mesh>
      <mesh position={[-0.15, 1.38, 0]} castShadow>
        <boxGeometry args={[1.72, 0.62, 1.64]} />
        <meshPhysicalMaterial color={paint} metalness={metalness} roughness={paintRoughness} clearcoat={1} />
      </mesh>
      <mesh position={[-0.18, 1.46, 0]} scale={[0.92, 0.9, 0.94]}>
        <boxGeometry args={[1.35, 0.5, 1.52]} />
        <meshPhysicalMaterial color="#11151b" metalness={0.25} roughness={0.12} transparent opacity={0.88} />
      </mesh>
      {[-1.55, 1.55].map((z) => (
        <mesh key={z} position={[1.72, 0.82, z * 0.6]} scale={[0.22, 0.12, 0.15]}>
          <sphereGeometry args={[1, 16, 16]} />
          <meshStandardMaterial color="#d7e5ee" emissive="#aaddff" emissiveIntensity={2} />
        </mesh>
      ))}
      <mesh position={[1.75, 0.83, 0]} castShadow>
        <boxGeometry args={[0.08, 0.34, 1.48]} />
        <meshStandardMaterial color="#090909" metalness={0.7} roughness={0.2} />
      </mesh>
      {wheelPositions.map((position) => (
        <group key={position.join('-')} position={position} rotation={[Math.PI / 2, 0, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.51 * wheel, 0.51 * wheel, 0.22, 32]} />
            <meshStandardMaterial color="#101114" roughness={0.72} />
          </mesh>
          <mesh position={[0, 0.12, 0]} castShadow>
            <cylinderGeometry args={[0.31 * wheel, 0.31 * wheel, 0.08, 10]} />
            <meshStandardMaterial color={wheel >= 1 ? '#bbbdbf' : '#74777b'} metalness={0.95} roughness={0.12} />
          </mesh>
          <mesh position={[0, 0.17, 0]}>
            <cylinderGeometry args={[0.07, 0.07, 0.04, 20]} />
            <meshStandardMaterial color="#151515" metalness={1} roughness={0.1} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

function SketchfabCar({ modelUrl, title, paint, finish, wheel }) {
  const iframe = useRef(null)
  const apiRef = useRef(null)
  const [viewerReady, setViewerReady] = useState(false)
  const [viewerState, setViewerState] = useState('loading')
  const modelUid = modelUrl?.match(/models\/([a-z0-9]+)/i)?.[1]

  useEffect(() => {
    let activeRequest = true
    if (!modelUid || !iframe.current) {
      setViewerState('fallback')
      return () => { activeRequest = false }
    }

    loadSketchfabApi().then((Sketchfab) => {
      if (!activeRequest || !iframe.current) return
      const client = new Sketchfab(iframe.current)
      client.init(modelUid, {
        autostart: 1,
        ui_controls: 1,
        ui_infos: 0,
        success(api) {
          api.start()
          api.addEventListener('viewerready', () => {
            if (!activeRequest) return
            apiRef.current = api
            setViewerReady(true)
          })
        },
        error() {
          if (activeRequest) setViewerState('fallback')
        },
      })
    }).catch(() => {
      if (activeRequest) setViewerState('fallback')
    })

    return () => {
      activeRequest = false
      apiRef.current = null
    }
  }, [modelUid])

  useEffect(() => {
    if (!viewerReady || !apiRef.current) return
    let activeRequest = true
    const api = apiRef.current
    const timer = setTimeout(() => {
      api.getMaterialList((error, materials) => {
        if (!activeRequest) return
        if (error || !Array.isArray(materials)) {
          setViewerState('fallback')
          return
        }
        const matches = materials
          .map((material) => ({ material, channelName: paintableMaterial(material) }))
          .filter((entry) => entry.channelName)
        if (!matches.length) {
          setViewerState('unsupported')
          return
        }
        let completed = 0
        let failed = false
        matches.forEach(({ material, channelName }) => {
          const updatedMaterial = JSON.parse(JSON.stringify(material))
          updatedMaterial.channels[channelName].color = paintRgb(paint.hex)
          api.setMaterial(updatedMaterial, (setMaterialError) => {
            if (!activeRequest) return
            if (setMaterialError) failed = true
            completed += 1
            if (completed === matches.length) setViewerState(failed ? 'fallback' : 'ready')
          })
        })
      })
    }, 60)
    return () => {
      activeRequest = false
      clearTimeout(timer)
    }
  }, [viewerReady, paint.hex, finish])

  if (viewerState === 'fallback' || viewerState === 'unsupported') {
    return (
      <div className="model-preview-fallback">
        <Canvas shadows camera={{ position: [5.2, 2.8, 5.2], fov: 32 }}>
          <color attach="background" args={['#08090a']} />
          <fog attach="fog" args={['#08090a', 8, 13]} />
          <ambientLight intensity={0.7} />
          <spotLight position={[4, 7, 4]} angle={0.42} penumbra={0.6} intensity={28} castShadow color="#ffffff" />
          <spotLight position={[-5, 3, -3]} angle={0.5} intensity={12} color="#d30919" />
          <ProceduralCar paint={paint.hex} finish={finish} wheel={wheel} />
          <ContactShadows position={[0, 0.05, 0]} opacity={0.65} scale={8} blur={2.2} far={2} />
          <Environment preset="city" />
          <OrbitControls makeDefault minDistance={4.2} maxDistance={8} minPolarAngle={Math.PI / 3.4} maxPolarAngle={Math.PI / 1.75} />
        </Canvas>
        <div className="model-preview-notice">
          {viewerState === 'unsupported'
            ? 'Este modelo não expõe material de pintura compatível; exibindo prévia configurável.'
            : 'Não foi possível editar este modelo externo; exibindo prévia configurável.'}
        </div>
      </div>
    )
  }

  return (
    <>
      <iframe
        ref={iframe}
        className="car-model-frame"
        title={`Modelo 3D de ${title}`}
        allow="autoplay; fullscreen; xr-spatial-tracking"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
      />
      <div className="model-preview-status">
        {viewerState === 'ready'
          ? `Modelo real · ${paint.name}`
          : 'Carregando modelo 3D...'}
      </div>
    </>
  )
}

function EngineInspection({ vehicle, selectedParts, onTogglePart }) {
  const brandName = vehicle?.brand?.name
  const photo = enginePhotos[brandName] || enginePhotos.Porsche
  const engineParts = [
    { id: 'p-turbo', label: 'Turbo' },
    { id: 'p-intercooler', label: 'Intercooler' },
    { id: 'p-intake-carbon', label: 'Admissão' },
    { id: 'p-ecu-stage1', label: 'ECU' },
  ]
  const photoHotspots = [
    { id: 'p-turbo', x: '61%', y: '31%' },
    { id: 'p-intercooler', x: '30%', y: '69%' },
    { id: 'p-intake-carbon', x: '74%', y: '42%' },
    { id: 'p-ecu-stage1', x: '44%', y: '53%' },
  ]

  return (
    <div className="engine-inspection">
      <img src={photo.src} alt={`Cofre do motor: ${photo.title}`} />
      <div className="engine-photo-note">
        <strong>{photo.title}</strong>
        <span>Imagem de referência; confirme a configuração exata na inspeção presencial.</span>
      </div>
      {photoHotspots.map((hotspot) => {
        const part = engineParts.find((item) => item.id === hotspot.id)
        const selected = selectedParts.some((item) => item.id === hotspot.id)
        return (
          <button
            key={hotspot.id}
            className={`engine-hotspot${selected ? ' selected' : ''}`}
            style={{ left: hotspot.x, top: hotspot.y }}
            onClick={() => onTogglePart({ id: hotspot.id })}
            aria-label={`${selected ? 'Remover' : 'Adicionar'} ${part.label}`}
            title={part.label}
          ><span /></button>
        )
      })}
      <div className="engine-legend">
        {engineParts.map((part) => {
          const selected = selectedParts.some((item) => item.id === part.id)
          return (
            <button key={part.id} className={selected ? 'selected' : ''} onClick={() => onTogglePart({ id: part.id })}>
              <span />{part.label}{selected ? ' · selecionado' : ''}
            </button>
          )
        })}
      </div>
      <div className="engine-credit">
        Foto: <a href={photo.source} target="_blank" rel="noreferrer">{photo.credit}</a>
        {' · '}<a href={photo.licenseUrl} target="_blank" rel="noreferrer">{photo.license}</a>
      </div>
    </div>
  )
}

function App() {
  const [catalog, setCatalog] = useState([])
  const [parts, setParts] = useState([])
  const [search, setSearch] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [selectedVehicle, setSelectedVehicle] = useState(null)
  const [selectedPaint, setSelectedPaint] = useState(colors[0])
  const [selectedParts, setSelectedParts] = useState([])
  const [category, setCategory] = useState('cat-wheels')
  const [wheelSize, setWheelSize] = useState(1)
  const [active, setActive] = useState('personalizar')
  const [history, setHistory] = useState([])
  const [future, setFuture] = useState([])
  const [sound, setSound] = useState(null)
  const [playing, setPlaying] = useState(null)
  const [volume, setVolume] = useState(0.7)
  const [menuOpen, setMenuOpen] = useState(false)
  const [token, setToken] = useState(() => localStorage.getItem('mecanica-token'))
  const [user, setUser] = useState(readStoredUser)
  const [garage, setGarage] = useState([])
  const [localDrafts, setLocalDrafts] = useState(readStoredDrafts)
  const [appointments, setAppointments] = useState([])
  const [authMode, setAuthMode] = useState('login')
  const [authForm, setAuthForm] = useState({ name: '', email: '', password: '' })
  const [contactPhone, setContactPhone] = useState('')
  const [preferredDate, setPreferredDate] = useState(nextLocalDate)
  const [preferredTime, setPreferredTime] = useState(slots[0])
  const [notice, setNotice] = useState(null)
  const [loading, setLoading] = useState(false)

  const vehicle = useMemo(() => selectedVehicle, [selectedVehicle])
  const filteredParts = parts.filter((part) => part.categoryId === category)
  const total = selectedParts.reduce((sum, part) => sum + Number(part.price), 0)
  const versions = catalog.flatMap((brand) => brand.models.flatMap((model) => model.versions.map((version) => ({
    ...version, model, brand,
  }))))

  useEffect(() => {
    let activeRequest = true
    Promise.all([
      apiRequest('/api/catalog', {}, null),
      apiRequest('/api/parts', {}, null),
    ]).then(([catalogData, partsData]) => {
      if (!activeRequest) return
      setCatalog(catalogData)
      setParts(partsData)
      const firstBrand = catalogData[0]
      const firstModel = firstBrand?.models?.[0]
      if (firstModel?.versions?.[0]) {
        setSelectedVehicle({ ...firstModel.versions[0], model: firstModel, brand: firstBrand })
      }
    }).catch((error) => {
      if (activeRequest) setNotice({ type: 'error', text: `Não foi possível carregar o catálogo: ${error.message}` })
    })
    return () => { activeRequest = false }
  }, [])

  useEffect(() => {
    gsap.fromTo('.hero-shell', { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' })
  }, [])

  useEffect(() => {
    if (!search.trim()) return undefined
    let activeRequest = true
    const timer = setTimeout(() => {
      apiRequest(`/api/catalog/search?q=${encodeURIComponent(search)}`, {}, null)
        .then((results) => { if (activeRequest) setSearchResults(results) })
        .catch((error) => { if (activeRequest) setNotice({ type: 'error', text: `Falha na busca: ${error.message}` }) })
    }, 250)
    return () => {
      activeRequest = false
      clearTimeout(timer)
    }
  }, [search])

  useEffect(() => {
    if (!token) return undefined
    let activeRequest = true
    Promise.all([
      apiRequest('/api/configurations', {}, token),
      apiRequest('/api/appointments', {}, token),
    ]).then(([saved, requests]) => {
      if (!activeRequest) return
      setGarage(saved)
      setAppointments(requests)
    }).catch((error) => {
      if (activeRequest) setNotice({ type: 'error', text: `Não foi possível sincronizar sua garagem: ${error.message}` })
    })
    return () => { activeRequest = false }
  }, [token])

  useEffect(() => { if (sound) sound.volume(volume) }, [volume, sound])

  function snapshot() {
    setHistory((items) => [...items.slice(-19), { parts: selectedParts, paint: selectedPaint, wheelSize }])
    setFuture([])
  }

  function togglePart(part) {
    const currentPart = parts.find((item) => item.id === part.id)
    if (!currentPart) return
    snapshot()
    if (selectedParts.some((item) => item.id === currentPart.id)) {
      setSelectedParts((items) => items.filter((item) => item.id !== currentPart.id))
    } else {
      setSelectedParts((items) => [...items, currentPart])
    }
  }

  function undo() {
    if (!history.length) return
    const previous = history[history.length - 1]
    setFuture((items) => [{ parts: selectedParts, paint: selectedPaint, wheelSize }, ...items])
    setHistory((items) => items.slice(0, -1))
    setSelectedParts(previous.parts)
    setSelectedPaint(previous.paint)
    setWheelSize(previous.wheelSize)
  }

  function redo() {
    if (!future.length) return
    const next = future[0]
    setHistory((items) => [...items, { parts: selectedParts, paint: selectedPaint, wheelSize }])
    setFuture((items) => items.slice(1))
    setSelectedParts(next.parts)
    setSelectedPaint(next.paint)
    setWheelSize(next.wheelSize)
  }

  function restore() {
    snapshot()
    setSelectedParts([])
    setSelectedPaint(colors[0])
    setWheelSize(1)
  }

  function playSound(part) {
    if (playing === part.id) {
      sound?.pause()
      setPlaying(null)
      return
    }
    sound?.stop()
    const next = new Howl({
      src: [part.audioUrl],
      volume,
      onend: () => setPlaying(null),
      onloaderror: (_id, error) => setNotice({ type: 'error', text: `Falha ao carregar o áudio: ${error}` }),
      onplayerror: () => setNotice({ type: 'error', text: 'O navegador bloqueou a reprodução do áudio.' }),
    })
    setSound(next)
    setPlaying(part.id)
    next.play()
  }

  async function handleAuth(event) {
    event.preventDefault()
    setLoading(true)
    try {
      const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login'
      const data = await apiRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify(authMode === 'register' ? authForm : { email: authForm.email, password: authForm.password }),
      }, null)
      localStorage.setItem('mecanica-token', data.token)
      localStorage.setItem('mecanica-user', JSON.stringify(data.user))
      setToken(data.token)
      setUser(data.user)
      setNotice({ type: 'success', text: `Bem-vindo${data.user.name ? `, ${data.user.name}` : ''}!` })
    } catch (error) {
      setNotice({ type: 'error', text: error.message })
    } finally {
      setLoading(false)
    }
  }

  function logout() {
    localStorage.removeItem('mecanica-token')
    localStorage.removeItem('mecanica-user')
    setToken(null)
    setUser(null)
    setGarage([])
    setAppointments([])
    setNotice({ type: 'success', text: 'Sessão encerrada.' })
  }

  function saveDraft() {
    if (!vehicle?.id) {
      setNotice({ type: 'error', text: 'Selecione um veículo antes de salvar o rascunho.' })
      return
    }
    const draft = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: vehicleLabel(vehicle),
      vehicleId: vehicle.id,
      items: selectedParts.map((part) => ({
        id: part.id, name: part.name, price: Number(part.price), category: part.categoryId,
      })),
      paint: { name: selectedPaint.name, hex: selectedPaint.hex, finish: selectedPaint.finish },
      wheelSize,
      createdAt: new Date().toISOString(),
    }
    const nextDrafts = [draft, ...localDrafts]
    try {
      writeStoredDrafts(nextDrafts)
      setLocalDrafts(nextDrafts)
      setNotice({ type: 'success', text: 'Rascunho salvo neste dispositivo.' })
      setActive('rascunhos')
    } catch (error) {
      setNotice({ type: 'error', text: `Não foi possível salvar o rascunho: ${error.message}` })
    }
  }

  async function saveConfiguration() {
    if (!token) {
      saveDraft()
      return
    }
    if (!vehicle?.id) {
      setNotice({ type: 'error', text: 'Selecione um veículo antes de salvar.' })
      return
    }
    setLoading(true)
    try {
      const saved = await apiRequest('/api/configurations', {
        method: 'POST',
        body: JSON.stringify({
          name: vehicleLabel(vehicle),
          vehicleId: vehicle.id,
          items: selectedParts.map((part) => ({
            id: part.id, name: part.name, price: Number(part.price), category: part.categoryId,
          })),
          paint: { hex: selectedPaint.hex, finish: selectedPaint.finish },
          wheelSize,
        }),
      }, token)
      setGarage((items) => [saved, ...items])
      setNotice({ type: 'success', text: 'Configuração salva na sua garagem.' })
      gsap.to('.save-button', { scale: 0.94, duration: 0.12, yoyo: true, repeat: 1 })
    } catch (error) {
      setNotice({ type: 'error', text: `Não foi possível salvar: ${error.message}` })
    } finally {
      setLoading(false)
    }
  }

  function deleteDraft(id) {
    const nextDrafts = localDrafts.filter((draft) => draft.id !== id)
    try {
      writeStoredDrafts(nextDrafts)
      setLocalDrafts(nextDrafts)
      setNotice({ type: 'success', text: 'Rascunho removido deste dispositivo.' })
    } catch (error) {
      setNotice({ type: 'error', text: `Não foi possível remover o rascunho: ${error.message}` })
    }
  }

  async function importDrafts() {
    if (!token || !localDrafts.length) return
    setLoading(true)
    let remainingDrafts = localDrafts
    let importedCount = 0
    try {
      for (const draft of localDrafts) {
        const saved = await apiRequest('/api/configurations', {
          method: 'POST',
          body: JSON.stringify({
            name: draft.name,
            vehicleId: draft.vehicleId,
            items: draft.items.map((item) => ({
              id: item.id, name: item.name, price: Number(item.price), category: item.category,
            })),
            paint: draft.paint,
            wheelSize: draft.wheelSize,
          }),
        }, token)
        remainingDrafts = remainingDrafts.filter((item) => item.id !== draft.id)
        writeStoredDrafts(remainingDrafts)
        setLocalDrafts(remainingDrafts)
        setGarage((items) => [saved, ...items])
        importedCount += 1
      }
      setNotice({ type: 'success', text: `${importedCount} rascunho(s) importado(s) para sua garagem.` })
    } catch (error) {
      setNotice({ type: 'error', text: `Importação interrompida após ${importedCount} rascunho(s): ${error.message}` })
    } finally {
      setLoading(false)
    }
  }

  function loadConfiguration(saved) {
    const savedVehicle = versions.find((item) => item.id === saved.vehicleId)
    if (savedVehicle) setSelectedVehicle(savedVehicle)
    snapshot()
    setSelectedParts(saved.items.map((item) => parts.find((part) => part.id === item.id) || item))
    setSelectedPaint({
      ...(colors.find((color) => color.hex === saved.paint.hex) || { name: 'Cor salva' }),
      ...saved.paint,
    })
    setWheelSize(saved.wheelSize || 1)
    setActive('personalizar')
    setNotice({ type: 'success', text: `Configuração carregada: ${saved.name}` })
  }

  async function deleteConfiguration(id) {
    try {
      await apiRequest(`/api/configurations/${encodeURIComponent(id)}`, { method: 'DELETE' }, token)
      setGarage((items) => items.filter((item) => item.id !== id))
      setNotice({ type: 'success', text: 'Configuração removida da garagem.' })
    } catch (error) {
      setNotice({ type: 'error', text: `Não foi possível remover: ${error.message}` })
    }
  }

  async function requestAppointment(event) {
    event.preventDefault()
    if (!vehicle?.id) {
      setNotice({ type: 'error', text: 'Selecione um veículo antes de pedir o agendamento.' })
      return
    }
    setLoading(true)
    try {
      const request = await apiRequest('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: vehicle.id,
          partIds: selectedParts.map((part) => part.id),
          preferredDate,
          preferredTime,
          contactPhone,
        }),
      }, token)
      setAppointments((items) => [request, ...items])
      setNotice({ type: 'success', text: 'Solicitação enviada. A oficina precisa confirmar o horário.' })
      setActive('garagem')
    } catch (error) {
      setNotice({ type: 'error', text: `Não foi possível enviar: ${error.message}` })
    } finally {
      setLoading(false)
    }
  }

  async function cancelAppointment(id) {
    try {
      await apiRequest(`/api/appointments/${encodeURIComponent(id)}`, { method: 'DELETE' }, token)
      setAppointments((items) => items.filter((item) => item.id !== id))
      setNotice({ type: 'success', text: 'Solicitação pendente cancelada.' })
    } catch (error) {
      setNotice({ type: 'error', text: `Não foi possível cancelar: ${error.message}` })
    }
  }

  function selectVehicle(nextVehicle) {
    setSelectedVehicle(nextVehicle)
    setSearch('')
    setSearchResults([])
    setActive('personalizar')
  }

  const navItems = [
    ['personalizar', 'Configurador'],
    ['modelos', 'Modelos'],
    ['rascunhos', 'Rascunhos'],
    ['garagem', 'Minha garagem'],
    ['agendamento', 'Agendar oficina'],
  ]

  function renderAuthForm() {
    return (
      <form className="account-form" onSubmit={handleAuth}>
        <div className="account-form-head">
          <span className="account-icon"><UserRound size={20} /></span>
          <div>
            <p className="eyebrow">Garagem online</p>
            <h2>{authMode === 'login' ? 'Entre na sua conta' : 'Crie sua conta'}</h2>
          </div>
        </div>
        {authMode === 'register' && (
          <label>Nome completo<input required minLength="2" value={authForm.name} onChange={(event) => setAuthForm({ ...authForm, name: event.target.value })} /></label>
        )}
        <label>E-mail<input type="email" required autoComplete="email" value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} /></label>
        <label>Senha<input type="password" required minLength="6" autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} /></label>
        <button className="primary-button" disabled={loading}>{loading ? 'Aguarde...' : authMode === 'login' ? 'Entrar' : 'Criar conta'}</button>
        <button type="button" className="text-button" onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}>
          {authMode === 'login' ? 'Ainda não tem conta? Cadastre-se' : 'Já tem conta? Entrar'}
        </button>
      </form>
    )
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <button className="icon-button mobile-menu" onClick={() => setMenuOpen(!menuOpen)} aria-label="Abrir menu"><Menu size={20} /></button>
        <button className="brand" onClick={() => setActive('personalizar')} aria-label="Mecânica home">
          <span className="brand-mark">M</span>
          <span>MECÂNICA<small>OFICINA ONLINE</small></span>
        </button>
        <nav className={menuOpen ? 'open' : ''}>
          {navItems.map(([id, name]) => (
            <button key={id} className={active === id ? 'active' : ''} onClick={() => { setActive(id); setMenuOpen(false) }}>{name}</button>
          ))}
        </nav>
        <div className="top-actions">
          {token
            ? <button className="icon-button" onClick={logout} aria-label="Sair da conta" title="Sair"><LogOut size={17} /></button>
            : <button className="icon-button" onClick={() => setActive('garagem')} aria-label="Entrar na conta" title="Minha conta"><UserRound size={17} /></button>}
          <button className="icon-button" onClick={undo} aria-label="Desfazer"><Undo2 size={18} /></button>
          <button className="icon-button" onClick={redo} aria-label="Refazer"><Redo2 size={18} /></button>
          <button className="icon-button bag" onClick={() => setActive('garagem')} aria-label="Abrir garagem"><ShoppingBag size={18} /><span>{selectedParts.length}</span></button>
        </div>
      </header>

      {notice && (
        <div className={`notice ${notice.type}`} role="status">
          {notice.type === 'error' ? <AlertCircle size={16} /> : <CircleCheck size={16} />}
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} aria-label="Fechar mensagem">×</button>
        </div>
      )}

      {active === 'personalizar' && (
        <section className="hero-shell">
          <aside className="vehicle-panel">
            <p className="eyebrow">Seu veículo</p>
            <div className="search-box">
              <Search size={17} />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Marca ou modelo" />
            </div>
            {search.trim() && searchResults.length > 0 && (
              <div className="search-results">
                {searchResults.map((item) => (
                  <button key={item.id} onClick={() => selectVehicle(item)}>
                    <span>{item.brand?.name}</span><strong>{item.model?.name}</strong><small>{item.year} · {item.name}</small>
                  </button>
                ))}
              </div>
            )}
            <div className="vehicle-select">
              <label>Marca</label>
              <select value={vehicle?.brand?.id || catalog[0]?.id || ''} onChange={(event) => {
                const brand = catalog.find((item) => item.id === event.target.value)
                const model = brand?.models?.[0]
                if (model?.versions?.[0]) selectVehicle({ ...model.versions[0], model, brand })
              }}>
                {catalog.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
              </select>
            </div>
            <div className="vehicle-select">
              <label>Modelo</label>
              <select value={vehicle?.model?.id || ''} onChange={(event) => {
                const model = catalog.flatMap((brand) => brand.models).find((item) => item.id === event.target.value)
                const brand = catalog.find((item) => item.id === model?.brandId)
                if (model?.versions?.[0]) selectVehicle({ ...model.versions[0], model, brand })
              }}>
                {catalog.flatMap((brand) => brand.models).map((model) => <option key={model.id} value={model.id}>{model.name}</option>)}
              </select>
            </div>
            <div className="vehicle-select">
              <label>Versão</label>
              <select value={vehicle?.id || ''} onChange={(event) => {
                const nextVehicle = versions.find((item) => item.id === event.target.value)
                if (nextVehicle) selectVehicle(nextVehicle)
              }}>
                {versions.map((version) => <option key={version.id} value={version.id}>{version.year} · {version.name}</option>)}
              </select>
            </div>
            <div className="vehicle-panel-note"><CarFront size={16} /> Modelos 3D interativos com créditos do autor.</div>
          </aside>

          <section className="viewer">
            <div className="viewer-head">
              <div>
                <p className="eyebrow">{category === 'cat-engine' ? 'Inspeção do motor' : 'Configurando'}</p>
                <h1>{vehicle?.brand?.name || 'Porsche'} <strong>{vehicle?.model?.name || '911 Carrera'}</strong></h1>
              </div>
              <button className="icon-button" onClick={() => document.querySelector('.viewer')?.requestFullscreen?.()} aria-label="Tela cheia"><Maximize2 size={18} /></button>
            </div>

            <div className="canvas-wrap">
              {category === 'cat-engine' ? (
                <EngineInspection vehicle={vehicle} selectedParts={selectedParts} onTogglePart={togglePart} />
              ) : vehicle?.model?.model3d ? (
                <SketchfabCar
                  key={vehicle.model.model3d}
                  modelUrl={vehicle.model.model3d}
                  title={vehicleLabel(vehicle)}
                  paint={selectedPaint}
                  finish={selectedPaint.finish}
                  wheel={wheelSize}
                />
              ) : (
                <Canvas shadows camera={{ position: [5.2, 2.8, 5.2], fov: 32 }}>
                  <color attach="background" args={['#08090a']} />
                  <fog attach="fog" args={['#08090a', 8, 13]} />
                  <ambientLight intensity={0.7} />
                  <spotLight position={[4, 7, 4]} angle={0.42} penumbra={0.6} intensity={28} castShadow color="#ffffff" />
                  <spotLight position={[-5, 3, -3]} angle={0.5} intensity={12} color="#d30919" />
                  <ProceduralCar paint={selectedPaint.hex} finish={selectedPaint.finish} wheel={wheelSize} />
                  <ContactShadows position={[0, 0.05, 0]} opacity={0.65} scale={8} blur={2.2} far={2} />
                  <Environment preset="city" />
                  <OrbitControls makeDefault minDistance={4.2} maxDistance={8} minPolarAngle={Math.PI / 3.4} maxPolarAngle={Math.PI / 1.75} />
                </Canvas>
              )}
              {category !== 'cat-engine' && (
                <>
                  {!vehicle?.model?.model3d && <div className="model-badge"><span>3D</span>Prévia 3D aproximada</div>}
                  <div className="view-controls">
                    <button aria-label="Virar esquerda" onClick={() => setWheelSize((size) => Math.max(0.95, size - 0.05))}><ChevronLeft size={16} /></button>
                    <button aria-label="Restaurar configuração" onClick={restore}><RotateCw size={16} /></button>
                    <button aria-label="Abrir lista de modelos" onClick={() => setActive('modelos')}><ChevronRight size={16} /></button>
                  </div>
                </>
              )}
            </div>
            <div className="vehicle-specs">
              <div><Gauge size={17} /><span>Potência original</span><strong>{vehicle?.powerHp || '—'} cv</strong></div>
              <div><span>Torque original</span><strong>{vehicle?.torqueNm || '—'} Nm</strong></div>
              <div><span>Motor</span><strong>{vehicle?.engine || 'Selecione um veículo'}</strong></div>
            </div>
            {vehicle?.model?.model3dSourceUrl && (
              <div className="model-credit">
                Modelo por <a href={vehicle.model.model3dSourceUrl} target="_blank" rel="noreferrer">{vehicle.model.model3dAuthor}</a>
                {' · '}<a href={vehicle.model.model3dLicenseUrl} target="_blank" rel="noreferrer">{vehicle.model.model3dLicense}</a>
                <span> · modelo comunitário; a versão pode diferir do veículo selecionado</span>
              </div>
            )}
          </section>

          <aside className="parts-panel">
            <div className="parts-tabs">
              {[
                ['cat-wheels', 'Rodas'],
                ['cat-exhaust', 'Escapamento'],
                ['cat-engine', 'Motor'],
                ['cat-suspension', 'Suspensão'],
              ].map(([id, name]) => <button key={id} className={category === id ? 'active' : ''} onClick={() => setCategory(id)}>{name}</button>)}
            </div>

            <div className="custom-section">
              {category === 'cat-wheels' ? (
                <>
                  <p className="eyebrow">Aço & acabamento</p>
                  <h2>Rodas</h2>
                  <div className="wheel-options">
                    {filteredParts.map((part) => (
                      <button key={part.id} className={selectedParts.some((item) => item.id === part.id) ? 'selected' : ''} onClick={() => togglePart(part)}>
                        <span className="wheel-preview">F I-R</span>
                        <strong>{part.name}</strong>
                        <small>R$ {Number(part.price).toLocaleString('pt-BR')}</small>
                      </button>
                    ))}
                  </div>
                  <div className="range-row"><span>Tamanho</span><strong>{Math.round(20 * wheelSize)}"</strong></div>
                  <input type="range" min="0.95" max="1.1" step="0.05" value={wheelSize} onChange={(event) => setWheelSize(Number(event.target.value))} />
                </>
              ) : (
                <>
                  <p className="eyebrow">{category === 'cat-exhaust' ? 'Áudio demonstrativo' : 'Catálogo premium'}</p>
                  <h2>{category === 'cat-exhaust' ? 'Escapamentos' : category === 'cat-engine' ? 'Motor e modificações' : 'Suspensão'}</h2>
                  {category === 'cat-engine' && (
                    <p className="panel-note">Toque nos pontos da foto ou selecione uma peça. Ganhos de potência dependem de avaliação técnica.</p>
                  )}
                  {category === 'cat-exhaust' && <p className="panel-note">Sons simulados para demonstração; não são gravações de veículos reais.</p>}
                  <div className="part-list">
                    {filteredParts.map((part) => (
                      <article key={part.id} className={selectedParts.some((item) => item.id === part.id) ? 'selected' : ''}>
                        <button className="part-main" onClick={() => togglePart(part)}>
                          <span>{part.manufacturerId === 'mf-akrapovic' ? 'AKRAPOVIČ' : category === 'cat-engine' ? 'MOTOR' : category === 'cat-exhaust' ? 'PERFIL DE SOM' : 'MEC'}</span>
                          <strong>{part.name}</strong>
                          <small>R$ {Number(part.price).toLocaleString('pt-BR')}</small>
                          {part.description && <small className="part-description">{part.description}</small>}
                        </button>
                        {category === 'cat-exhaust' && part.audioUrl && (
                          <div className="audio-row">
                            <button onClick={() => playSound(part)} aria-label={playing === part.id ? 'Pausar som' : 'Ouvir som'}>
                              {playing === part.id ? <Pause size={15} /> : <Play size={15} />}
                            </button>
                            <Volume2 size={14} />
                            <input type="range" min="0" max="1" step="0.05" value={volume} onChange={(event) => setVolume(Number(event.target.value))} aria-label="Volume do escapamento" />
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="paint-section">
              <p className="eyebrow">Pintura registrada no projeto</p>
              <div className="paint-grid">
                {colors.map((color) => (
                  <button key={color.name} title={`${color.name} · ${color.finish}`} className={selectedPaint.name === color.name ? 'selected' : ''} style={{ '--paint': color.hex }} onClick={() => {
                    snapshot()
                    setSelectedPaint(color)
                  }}><span /></button>
                ))}
                <label className="custom-color" title="Cor personalizada"><input type="color" value={selectedPaint.hex} onChange={(event) => {
                  snapshot()
                  setSelectedPaint({ name: 'Cor personalizada', hex: event.target.value, finish: 'Metálico' })
                }} /><span /></label>
              </div>
            </div>

            <div className="summary">
              <div><span>Modificações</span><strong>{selectedParts.length}</strong></div>
              <div className="total"><span>Total estimado</span><strong>R$ {total.toLocaleString('pt-BR')}</strong></div>
              <div className={token ? 'summary-actions with-draft' : 'summary-actions'}>
                <button onClick={restore}><RotateCcw size={15} /> Restaurar</button>
                {token && <button onClick={saveDraft} aria-label="Salvar rascunho neste dispositivo" title="Salvar rascunho"><FileText size={14} /><span>Rascunho</span></button>}
                <button className="save-button" onClick={saveConfiguration} disabled={loading} aria-label={token ? 'Salvar na garagem da conta' : 'Salvar rascunho'}><Save size={14} /><span>{token ? 'Garagem' : 'Salvar'}</span></button>
                <button onClick={() => setActive('agendamento')} aria-label="Agendar instalação"><CalendarDays size={15} /></button>
              </div>
            </div>
          </aside>
        </section>
      )}

      {active === 'modelos' && (
        <section className="page-shell models-page">
          <div className="page-heading">
            <p className="eyebrow">Catálogo de veículos</p>
            <h1>Escolha seu próximo projeto</h1>
            <p>Modelos 3D interativos de carros reais. As versões dos arquivos comunitários podem diferir do ano do catálogo.</p>
          </div>
          <div className="model-grid">
            {versions.map((item) => (
              <article className="model-card" key={item.id}>
                {item.model.image ? <img src={item.model.image} alt={`${item.brand.name} ${item.model.name}`} /> : <div className="model-card-placeholder"><CarFront size={40} /></div>}
                <div className="model-card-copy">
                  <p className="eyebrow">{item.brand.name} · {item.year}</p>
                  <h2>{item.model.name}</h2>
                  <p>{item.engine} · {item.powerHp} cv</p>
                  <button className="primary-button" onClick={() => selectVehicle(item)}><CarFront size={16} /> Configurar veículo</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {active === 'rascunhos' && (
        <section className="page-shell drafts-page">
          <div className="page-heading">
            <p className="eyebrow">Projetos neste dispositivo</p>
            <h1>Rascunhos</h1>
            <p>Salve e continue seus projetos sem criar uma conta. Os rascunhos ficam apenas neste navegador.</p>
          </div>
          {token && localDrafts.length > 0 && (
            <div className="draft-import-note">
              <p>Você tem {localDrafts.length} rascunho(s) local(is). Se quiser, importe-os para a garagem da sua conta.</p>
              <button className="primary-button" onClick={importDrafts} disabled={loading}>
                <FileText size={15} />{loading ? 'Importando...' : 'Importar para minha garagem'}
              </button>
            </div>
          )}
          {localDrafts.length ? (
            <div className="draft-grid">
              {localDrafts.map((draft) => {
                const colorHex = /^#[\da-f]{6}$/i.test(draft.paint?.hex || '') ? draft.paint.hex : '#555'
                const partsTotal = draft.items.reduce((sum, item) => sum + Number(item.price), 0)
                return (
                  <article className="saved-card draft-card" key={draft.id}>
                    <div className="draft-card-copy">
                      <span className="draft-color-chip" style={{ '--draft-color': colorHex }} aria-label={`Pintura ${colorHex}`} />
                      <div>
                        <p className="eyebrow">{draft.paint?.finish || 'Personalizado'} · {new Date(draft.createdAt).toLocaleDateString('pt-BR')}</p>
                        <h3>{draft.name}</h3>
                        <p>{draft.items.length} modificações · R$ {partsTotal.toLocaleString('pt-BR')}</p>
                      </div>
                    </div>
                    <div className="draft-actions">
                      <button className="primary-button" onClick={() => loadConfiguration(draft)}>Abrir projeto</button>
                      <button className="icon-button" onClick={() => deleteDraft(draft.id)} aria-label="Excluir rascunho"><Trash2 size={16} /></button>
                    </div>
                  </article>
                )
              })}
            </div>
          ) : (
            <div className="empty-state draft-empty">
              <p>Você ainda não tem rascunhos neste dispositivo. Configure um veículo e salve o projeto sem precisar entrar.</p>
              <button className="primary-button" onClick={() => setActive('personalizar')}><CarFront size={15} /> Criar projeto</button>
            </div>
          )}
        </section>
      )}

      {active === 'garagem' && (
        <section className="page-shell garage-page">
          <div className="page-heading">
            <p className="eyebrow">Área do cliente</p>
            <h1>Minha garagem</h1>
            <p>Guarde projetos e acompanhe solicitações de modificações na oficina.</p>
          </div>
          {!token ? renderAuthForm() : (
            <>
              <div className="signed-in">
                <div><span className="account-icon"><UserRound size={20} /></span><span>Conectado como <strong>{user?.name || user?.email}</strong></span></div>
                <button className="text-button" onClick={logout}><LogOut size={15} /> Sair</button>
              </div>
              <div className="garage-columns">
                <section className="garage-section">
                  <div className="section-title"><h2><Save size={18} /> Configurações salvas</h2><span>{garage.length}</span></div>
                  {garage.length ? garage.map((saved) => (
                    <article className="saved-card" key={saved.id}>
                      <div><p className="eyebrow">{saved.paint?.finish || 'Personalizado'}</p><h3>{saved.name}</h3><p>{saved.items.length} modificações · R$ {saved.items.reduce((sum, item) => sum + Number(item.price), 0).toLocaleString('pt-BR')}</p></div>
                      <div className="saved-actions">
                        <button className="primary-button" onClick={() => loadConfiguration(saved)}>Abrir projeto</button>
                        <button className="icon-button" onClick={() => deleteConfiguration(saved.id)} aria-label="Excluir configuração"><Trash2 size={16} /></button>
                      </div>
                    </article>
                  )) : <p className="empty-state">Ainda não há projetos salvos. Configure um carro e toque em “Salvar”.</p>}
                </section>
                <section className="garage-section">
                  <div className="section-title"><h2><CalendarDays size={18} /> Solicitações de oficina</h2><span>{appointments.length}</span></div>
                  {appointments.length ? appointments.map((request) => (
                    <article className="saved-card appointment-card" key={request.id}>
                      <div>
                        <p className="eyebrow status-pending">Aguardando confirmação</p>
                        <h3>{request.vehicleName}</h3>
                        <p>{request.preferredDate} · preferência às {request.preferredTime}</p>
                        <p>{request.items.length} modificações · estimativa R$ {Number(request.estimatedTotal).toLocaleString('pt-BR')}</p>
                      </div>
                      {request.status === 'pending' && <button className="icon-button" onClick={() => cancelAppointment(request.id)} aria-label="Cancelar solicitação"><Trash2 size={16} /></button>}
                    </article>
                  )) : <p className="empty-state">Nenhuma solicitação enviada. Escolha as modificações e peça um horário.</p>}
                </section>
              </div>
            </>
          )}
        </section>
      )}

      {active === 'agendamento' && (
        <section className="page-shell booking-page">
          <div className="page-heading">
            <p className="eyebrow">Atendimento presencial</p>
            <h1>Solicitar agendamento</h1>
            <p>Escolha uma data e horário preferidos. A equipe da oficina confirmará a disponibilidade.</p>
          </div>
          {!token ? (
            <div className="booking-login">
              <p>Entre ou crie uma conta para enviar e acompanhar sua solicitação.</p>
              {renderAuthForm()}
            </div>
          ) : (
            <form className="booking-layout" onSubmit={requestAppointment}>
              <div className="booking-form">
                <label>Veículo selecionado<select value={vehicle?.id || ''} onChange={(event) => {
                  const nextVehicle = versions.find((item) => item.id === event.target.value)
                  if (nextVehicle) setSelectedVehicle(nextVehicle)
                }}>
                  {versions.map((item) => <option key={item.id} value={item.id}>{vehicleLabel(item)}</option>)}
                </select></label>
                <label>Telefone para contato<input required type="tel" minLength="8" maxLength="25" value={contactPhone} onChange={(event) => setContactPhone(event.target.value)} placeholder="(11) 99999-9999" /></label>
                <label>Data preferida<input required type="date" min={nextLocalDate()} value={preferredDate} onChange={(event) => setPreferredDate(event.target.value)} /></label>
                <fieldset>
                  <legend>Horário preferido</legend>
                  <div className="slot-options">
                    {slots.map((time) => (
                      <button key={time} type="button" className={preferredTime === time ? 'selected' : ''} onClick={() => setPreferredTime(time)}>{time}</button>
                    ))}
                  </div>
                  <p>Horários demonstrativos; todos ficam sujeitos à confirmação da oficina.</p>
                </fieldset>
                <div className="booking-notice"><AlertCircle size={16} /> O envio cria uma solicitação pendente, não uma reserva confirmada.</div>
                <button className="primary-button" disabled={loading}><CalendarDays size={16} /> {loading ? 'Enviando...' : 'Enviar solicitação'}</button>
              </div>
              <aside className="booking-summary">
                <p className="eyebrow">Resumo do projeto</p>
                <h2>{vehicleLabel(vehicle) || 'Selecione um veículo'}</h2>
                <div className="booking-mods">
                  {selectedParts.length ? selectedParts.map((part) => <div key={part.id}><span>{part.name}</span><strong>R$ {Number(part.price).toLocaleString('pt-BR')}</strong></div>) : <p>Nenhuma modificação selecionada.</p>}
                </div>
                <div className="booking-total"><span>Estimativa de peças</span><strong>R$ {total.toLocaleString('pt-BR')}</strong></div>
                <p className="panel-note">Estimativa baseada no catálogo. Mão de obra, compatibilidade e valor final serão confirmados pela oficina.</p>
                <button type="button" className="text-button" onClick={() => setActive('personalizar')}><Wrench size={15} /> Voltar ao configurador</button>
              </aside>
            </form>
          )}
        </section>
      )}
    </main>
  )
}

export default App
