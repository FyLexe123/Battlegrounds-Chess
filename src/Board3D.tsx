import { useEffect, useRef, useState } from 'react'
import {
  type AbstractMesh,
  Animation,
  CubicEase,
  EasingFunction,
  ArcRotateCamera,
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  HemisphericLight,
  MeshBuilder,
  PointerEventTypes,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core'
import { type Move, type Square } from 'chess.js'
import '@babylonjs/loaders/glTF'

type PieceView = { square: Square; type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k'; color: 'w' | 'b' }
type Board3DProps = {
  theme: 'light' | 'dark'
  resetKey: number
  cameraMode: 'free' | 'follow' | 'cinematic'
  focusSquare: Square | null
  onCameraModeChange: (mode: 'free' | 'follow' | 'cinematic') => void
  pieces: PieceView[]
  selected: Square | null
  legalTargets: Square[]
  onSquareClick: (square: Square) => void
  lastMove: Move | null
  checkSquare: Square | null
}

export default function Board3D({ theme, resetKey, cameraMode, focusSquare, onCameraModeChange, pieces, selected, legalTargets, lastMove, checkSquare, onSquareClick }: Board3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const cameraRef = useRef<ArcRotateCamera | null>(null)
  const sceneRef = useRef<Scene | null>(null)
  const shadowsRef = useRef<ShadowGenerator | null>(null)
  const whiteMaterialRef = useRef<StandardMaterial | null>(null)
  const blackMaterialRef = useRef<StandardMaterial | null>(null)
  const pieceRootsRef = useRef<TransformNode[]>([])
  const pieceAssetsRef = useRef<Map<string, AbstractMesh>>(new Map())
  const squareMeshesRef = useRef<Map<Square, AbstractMesh>>(new Map())
  const onSquareClickRef = useRef(onSquareClick)
  const [assetState, setAssetState] = useState('3D arena hazırlanıyor…')
  const [sceneReady, setSceneReady] = useState(false)

  useEffect(() => {
    onSquareClickRef.current = onSquareClick
  }, [onSquareClick])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const isCompactDevice = window.matchMedia('(max-width: 760px)').matches
    const engine = new Engine(canvas, true, { antialias: true, stencil: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' })
    engine.setHardwareScalingLevel(isCompactDevice ? 1.12 : 1)
    const scene = new Scene(engine)
    sceneRef.current = scene
    scene.clearColor = theme === 'light' ? new Color4(0.78, 0.84, 0.92, 1) : new Color4(0.025, 0.04, 0.07, 1)

    const camera = new ArcRotateCamera('arena-camera', -Math.PI / 2, 1.12, 13, Vector3.Zero(), scene)
    camera.lowerRadiusLimit = 9
    camera.upperRadiusLimit = 28
    camera.wheelPrecision = 42
    camera.pinchDeltaPercentage = 0.012
    camera.panningSensibility = 0
    camera.inertia = 0.82
    camera.attachControl(canvas, true)
    cameraRef.current = camera

    const ambient = new HemisphericLight('arena-ambient', new Vector3(0, 1, 0), scene)
    ambient.intensity = 0.68
    ambient.diffuse = new Color3(0.72, 0.82, 1)
    ambient.groundColor = theme === 'light' ? new Color3(0.38, 0.44, 0.54) : new Color3(0.075, 0.105, 0.17)

    const keyLight = new DirectionalLight('arena-key-light', new Vector3(-0.55, -1, -0.45), scene)
    keyLight.position = new Vector3(-7, 13, -8)
    keyLight.intensity = 2.0
    keyLight.shadowMinZ = 1
    keyLight.shadowMaxZ = 35

    const rimLight = new DirectionalLight('arena-rim-light', new Vector3(0.65, -0.42, 0.58), scene)
    rimLight.position = new Vector3(8, 7, 6)
    rimLight.intensity = 0.62
    rimLight.diffuse = new Color3(0.32, 0.62, 1)
    rimLight.specular = new Color3(0.5, 0.72, 1)

    const shadows = new ShadowGenerator(isCompactDevice ? 768 : 1536, keyLight)
    shadows.useBlurExponentialShadowMap = true
    shadows.blurKernel = isCompactDevice ? 18 : 28
    shadows.setDarkness(0.28)
    shadowsRef.current = shadows

    const whiteMaterial = new StandardMaterial('white-chess-metal', scene)
    whiteMaterial.diffuseColor = new Color3(0.72, 0.82, 0.94)
    whiteMaterial.specularColor = new Color3(0.95, 0.98, 1)
    whiteMaterial.emissiveColor = new Color3(0.035, 0.045, 0.065)
    whiteMaterialRef.current = whiteMaterial

    const blackMaterial = new StandardMaterial('obsidian-chess-metal', scene)
    blackMaterial.diffuseColor = new Color3(0.035, 0.075, 0.13)
    blackMaterial.specularColor = new Color3(0.35, 0.48, 0.68)
    blackMaterial.emissiveColor = new Color3(0.008, 0.018, 0.035)
    blackMaterialRef.current = blackMaterial

    const floor = MeshBuilder.CreateGround('arena-floor', { width: 160, height: 160 }, scene)
    floor.position.y = -1.15
    const floorMaterial = new StandardMaterial('arena-floor-material', scene)
    floorMaterial.diffuseColor = theme === 'light' ? new Color3(0.52, 0.59, 0.69) : new Color3(0.025, 0.04, 0.065)
    floorMaterial.specularColor = new Color3(0.18, 0.24, 0.34)
    floor.material = floorMaterial
    floor.receiveShadows = true

    const attachSquare = (mesh: AbstractMesh, file: number, rank: number) => {
      const square = (String.fromCharCode(97 + file) + (rank + 1)) as Square
      mesh.metadata = { ...(mesh.metadata ?? {}), square }
      mesh.isPickable = true
      squareMeshesRef.current.set(square, mesh)
    }

    const addFallbackBoard = () => {
      const foundation = MeshBuilder.CreateBox('fallback-foundation', { width: 8.55, depth: 8.55, height: 0.3 }, scene)
      foundation.position.y = -0.18
      const baseMaterial = new StandardMaterial('fallback-base-material', scene)
      baseMaterial.diffuseColor = new Color3(0.025, 0.045, 0.075)
      foundation.material = baseMaterial
      shadows.addShadowCaster(foundation)

      for (let rank = 0; rank < 8; rank += 1) {
        for (let file = 0; file < 8; file += 1) {
          const tile = MeshBuilder.CreateBox('fallback-square-' + file + '-' + rank, { width: 0.99, depth: 0.99, height: 0.12 }, scene)
          tile.position.set(file - 3.5, 0.03, 3.5 - rank)
          const material = new StandardMaterial('fallback-material-' + file + '-' + rank, scene)
          material.diffuseColor = (file + rank) % 2 === 0 ? new Color3(0.62, 0.72, 0.84) : new Color3(0.055, 0.09, 0.15)
          material.specularColor = new Color3(0.28, 0.34, 0.42)
          tile.material = material
          tile.receiveShadows = true
          shadows.addShadowCaster(tile)
          attachSquare(tile, file, rank)
        }
      }
    }

    const observer = scene.onPointerObservable.add((pointerInfo) => {
      if (pointerInfo.type !== PointerEventTypes.POINTERPICK) return
      const pick = scene.pick(scene.pointerX, scene.pointerY, mesh => Boolean(mesh.metadata?.square))
      const square = pick?.hit ? pick.pickedMesh?.metadata?.square as Square | undefined : undefined
      if (square) onSquareClickRef.current(square)
    })

    let disposed = false
    void (async () => {
      let fpsArenaLoaded = false
      try {
        const { SceneLoader } = await import('@babylonjs/core')
        const arena = await SceneLoader.ImportMeshAsync('', '/blender-output/', 'fps-arena.glb', scene)
        if (disposed) return
        const arenaRoot = arena.meshes.find(mesh => mesh.name === '__root__') ?? arena.meshes[0]
        if (arenaRoot) arenaRoot.position.y = -0.5
        arena.meshes.forEach(mesh => {
          mesh.isPickable = false
          mesh.receiveShadows = true
          if (mesh.getTotalVertices() > 0) shadows.addShadowCaster(mesh)
        })
        fpsArenaLoaded = true
        setAssetState('BLENDER FPS ARENASI YÜKLENDİ')
      } catch (error) {
        if (disposed) return
        console.error('FPS arena GLB could not be loaded:', error)
        setAssetState('FPS ARENASI BEKLENİYOR · BLENDER TAHTASI YÜKLENECEK')
      }

      try {
        const { SceneLoader } = await import('@babylonjs/core')
        const imported = await SceneLoader.ImportMeshAsync('', '/blender-output/', 'starter-board.glb', scene)
        if (disposed) return
        imported.meshes.forEach(mesh => {
          mesh.receiveShadows = true
          const match = /Square_(\d+)_(\d+)/.exec(mesh.name)
          if (match) attachSquare(mesh, Number(match[1]), Number(match[2]))
          if (mesh.getTotalVertices() > 0) shadows.addShadowCaster(mesh)
        })
        setAssetState(fpsArenaLoaded ? 'BLENDER FPS ARENASI + TAHTA YÜKLENDİ' : 'BLENDER TAHTASI YÜKLENDİ')
      } catch (error) {
        if (disposed) return
        console.error('Starter board GLB could not be loaded:', error)
        addFallbackBoard()
        setAssetState('YEDEK 3D TAHTA · GLB YÜKLENEMEDİ')
      }

      try {
        const { SceneLoader } = await import('@babylonjs/core')
        const importedPieces = await SceneLoader.ImportMeshAsync('', '/blender-output/', 'chess-pieces.glb', scene)
        if (disposed) return
        importedPieces.meshes.forEach(mesh => {
          const match = /^Piece_(white|black)_(pawn|rook|knight|bishop|queen|king)$/.exec(mesh.name)
          if (!match || mesh.getTotalVertices() === 0) return
          pieceAssetsRef.current.set(mesh.name, mesh)
          mesh.setEnabled(false)
        })
        const loaded = pieceAssetsRef.current.size
        setAssetState(fpsArenaLoaded ? `FPS ARENASI · BLENDER · ${loaded}/12 TAŞ MODELİ` : loaded === 12 ? 'BLENDER · 12 ÖZEL SATRANÇ TAŞI AKTİF' : `BLENDER · ${loaded}/12 TAŞ MODELİ YÜKLENDİ`)
      } catch (error) {
        if (disposed) return
        console.error('Chess piece GLB could not be loaded; using procedural pieces:', error)
        pieceAssetsRef.current.clear()
        setAssetState('YEDEK 3D TAŞLAR · BLENDER MODELİ BEKLENİYOR')
      }
      setSceneReady(true)
    })()

    engine.runRenderLoop(() => { if (!disposed) scene.render() })
    const resize = () => engine.resize()
    window.addEventListener('resize', resize)

    return () => {
      disposed = true
      scene.onPointerObservable.remove(observer)
      window.removeEventListener('resize', resize)
      camera.detachControl()
      cameraRef.current = null
      sceneRef.current = null
      shadowsRef.current = null
      squareMeshesRef.current.clear()
      pieceRootsRef.current = []
      scene.dispose()
      engine.dispose()
    }
  }, [])

  useEffect(() => {
    const scene = sceneRef.current
    if (!scene) return
    scene.clearColor = theme === 'light' ? new Color4(0.78, 0.84, 0.92, 1) : new Color4(0.025, 0.04, 0.07, 1)
    const ambient = scene.getLightByName('arena-ambient') as HemisphericLight | null
    if (ambient) ambient.groundColor = theme === 'light' ? new Color3(0.38, 0.44, 0.54) : new Color3(0.075, 0.105, 0.17)
    const floorMaterial = scene.getMaterialByName('arena-floor-material') as StandardMaterial | null
    if (floorMaterial) floorMaterial.diffuseColor = theme === 'light' ? new Color3(0.52, 0.59, 0.69) : new Color3(0.025, 0.04, 0.065)
  }, [theme])

  useEffect(() => {
    const camera = cameraRef.current
    if (!camera || resetKey === 0) return
    camera.alpha = -Math.PI / 2
    camera.beta = 1.12
    camera.radius = 16.5
    camera.setTarget(Vector3.Zero())
  }, [resetKey])


  useEffect(() => {
    const camera = cameraRef.current
    const scene = sceneRef.current
    if (!camera || !scene || cameraMode === 'free') return

    const target = focusSquare
      ? new Vector3(focusSquare.charCodeAt(0) - 97 - 3.5, 0, 3.5 - (Number(focusSquare[1]) - 1))
      : Vector3.Zero()
    const targetAnimation = new Animation('camera-target-transition', 'target', 60, Animation.ANIMATIONTYPE_VECTOR3, Animation.ANIMATIONLOOPMODE_CONSTANT)
    targetAnimation.setKeys([
      { frame: 0, value: camera.target.clone() },
      { frame: 34, value: target },
    ])
    const animations = [targetAnimation]

    if (cameraMode === 'cinematic') {
      const cinematicAlpha = -Math.PI / 2 + (lastMove ? (lastMove.to.charCodeAt(0) - lastMove.from.charCodeAt(0)) * 0.055 : 0.28)
      const alphaAnimation = new Animation('camera-cinematic-alpha', 'alpha', 60, Animation.ANIMATIONTYPE_FLOAT, Animation.ANIMATIONLOOPMODE_CONSTANT)
      alphaAnimation.setKeys([{ frame: 0, value: camera.alpha }, { frame: 34, value: cinematicAlpha }])
      const betaAnimation = new Animation('camera-cinematic-beta', 'beta', 60, Animation.ANIMATIONTYPE_FLOAT, Animation.ANIMATIONLOOPMODE_CONSTANT)
      betaAnimation.setKeys([{ frame: 0, value: camera.beta }, { frame: 34, value: 0.92 }])
      const radiusAnimation = new Animation('camera-cinematic-radius', 'radius', 60, Animation.ANIMATIONTYPE_FLOAT, Animation.ANIMATIONLOOPMODE_CONSTANT)
      radiusAnimation.setKeys([{ frame: 0, value: camera.radius }, { frame: 34, value: 11.4 }])
      animations.push(alphaAnimation, betaAnimation, radiusAnimation)
    }

    scene.beginDirectAnimation(camera, animations, 0, 34, false)
  }, [cameraMode, focusSquare, lastMove])

  useEffect(() => {
    const scene = sceneRef.current
    const shadows = shadowsRef.current
    const whiteMaterial = whiteMaterialRef.current
    const blackMaterial = blackMaterialRef.current
    if (!scene || !sceneReady || !whiteMaterial || !blackMaterial) return

    pieceRootsRef.current.forEach(root => {
      root.getChildMeshes().forEach(mesh => mesh.dispose(false, false))
      root.dispose()
    })
    pieceRootsRef.current = []

    const createPiece = (piece: PieceView) => {
      const root = new TransformNode('piece-' + piece.square, scene)
      const file = piece.square.charCodeAt(0) - 97
      const rank = Number(piece.square[1])
      root.position.set(file - 3.5, 0.08, 3.5 - (rank - 1))
      const material = piece.color === 'w' ? whiteMaterial : blackMaterial
      const kindName: Record<PieceView['type'], string> = { p: 'pawn', r: 'rook', n: 'knight', b: 'bishop', q: 'queen', k: 'king' }
      const sideName = piece.color === 'w' ? 'white' : 'black'
      const asset = pieceAssetsRef.current.get(`Piece_${sideName}_${kindName[piece.type]}`)
      if (asset) {
        const model = asset.clone('piece-model-' + piece.square, root)
        if (model) {
          model.setEnabled(true)
          model.isPickable = true
          model.metadata = { ...(model.metadata ?? {}), square: piece.square }
          model.receiveShadows = true
          shadows?.addShadowCaster(model)
          pieceRootsRef.current.push(root)
          return
        }
      }

      const cylinder = (name: string, top: number, bottom: number, height: number, y: number) => {
        const mesh = MeshBuilder.CreateCylinder(name, { diameterTop: top, diameterBottom: bottom, height, tessellation: 12 }, scene)
        mesh.parent = root
        mesh.position.y = y
        mesh.material = material
        mesh.metadata = { square: piece.square }
        shadows?.addShadowCaster(mesh)
      }
      const sphere = (name: string, diameter: number, y: number) => {
        const mesh = MeshBuilder.CreateSphere(name, { diameter, segments: 12 }, scene)
        mesh.parent = root
        mesh.position.y = y
        mesh.material = material
        mesh.metadata = { square: piece.square }
        shadows?.addShadowCaster(mesh)
      }
      const box = (name: string, width: number, height: number, depth: number, x: number, y: number, z: number) => {
        const mesh = MeshBuilder.CreateBox(name, { width, height, depth }, scene)
        mesh.parent = root
        mesh.position.set(x, y, z)
        mesh.material = material
        mesh.metadata = { square: piece.square }
        shadows?.addShadowCaster(mesh)
      }
      const torus = (name: string, diameter: number, thickness: number, y: number) => {
        const mesh = MeshBuilder.CreateTorus(name, { diameter, thickness, tessellation: 16 }, scene)
        mesh.parent = root
        mesh.position.y = y
        mesh.material = material
        mesh.metadata = { square: piece.square }
        shadows?.addShadowCaster(mesh)
      }

      cylinder('piece-base', 0.58, 0.64, 0.14, 0.07)
      if (piece.type === 'p') {
        cylinder('pawn-stem', 0.19, 0.27, 0.36, 0.31)
        sphere('pawn-head', 0.28, 0.56)
      } else if (piece.type === 'r') {
        cylinder('rook-body', 0.34, 0.42, 0.46, 0.36)
        cylinder('rook-cap', 0.55, 0.55, 0.12, 0.65)
        for (const x of [-0.16, 0.16]) for (const z of [-0.16, 0.16]) box('rook-merlon', 0.12, 0.15, 0.12, x, 0.78, z)
      } else if (piece.type === 'n') {
        cylinder('knight-neck', 0.27, 0.40, 0.38, 0.34)
        sphere('knight-head', 0.38, 0.62)
        const muzzle = MeshBuilder.CreateCylinder('knight-muzzle', { diameterTop: 0.06, diameterBottom: 0.20, height: 0.24, tessellation: 10 }, scene)
        muzzle.parent = root
        muzzle.position.set(0, 0.62, -0.18)
        muzzle.rotation.x = -0.55
        muzzle.material = material
        muzzle.metadata = { square: piece.square }
        shadows?.addShadowCaster(muzzle)
      } else if (piece.type === 'b') {
        cylinder('bishop-stem', 0.22, 0.30, 0.42, 0.35)
        sphere('bishop-orb', 0.31, 0.62)
        cylinder('bishop-point', 0.02, 0.23, 0.24, 0.84)
        torus('bishop-collar', 0.36, 0.045, 0.55)
      } else if (piece.type === 'q') {
        cylinder('queen-stem', 0.24, 0.32, 0.48, 0.38)
        sphere('queen-crown', 0.34, 0.66)
        torus('queen-coronet', 0.46, 0.05, 0.82)
        for (let i = 0; i < 5; i += 1) {
          const angle = (Math.PI * 2 * i) / 5
          sphere('queen-jewel-' + i, 0.10, 0.86)
          const jewel = root.getChildMeshes().slice(-1)[0]
          jewel.position.x = Math.cos(angle) * 0.20
          jewel.position.z = Math.sin(angle) * 0.20
        }
      } else {
        cylinder('king-stem', 0.24, 0.32, 0.50, 0.39)
        sphere('king-orb', 0.24, 0.70)
        box('king-cross-vertical', 0.10, 0.30, 0.10, 0, 0.91, 0)
        box('king-cross-horizontal', 0.28, 0.10, 0.10, 0, 0.92, 0)
      }
      pieceRootsRef.current.push(root)
    }

    pieces.forEach(createPiece)
  }, [pieces, sceneReady])

  useEffect(() => {
    const scene = sceneRef.current
    if (!scene || !sceneReady || !lastMove) return

    const squarePosition = (square: Square, height = 0.08) => new Vector3(
      square.charCodeAt(0) - 97 - 3.5,
      height,
      3.5 - (Number(square[1]) - 1)
    )
    const animateRoot = (root: TransformNode, from: Square, to: Square) => {
      root.position.copyFrom(squarePosition(from))
      const animation = new Animation('piece-move-' + from + '-' + to, 'position', 60, Animation.ANIMATIONTYPE_VECTOR3, Animation.ANIMATIONLOOPMODE_CONSTANT)
      animation.setKeys([
        { frame: 0, value: squarePosition(from) },
        { frame: 13, value: squarePosition(to, 0.48) },
        { frame: 30, value: squarePosition(to) },
      ])
      const easing = new CubicEase()
      easing.setEasingMode(EasingFunction.EASINGMODE_EASEOUT)
      animation.setEasingFunction(easing)
      scene.beginDirectAnimation(root, [animation], 0, 30, false)
    }

    const movingRoot = pieceRootsRef.current.find(root => root.name === 'piece-' + lastMove.to)
    if (movingRoot) animateRoot(movingRoot, lastMove.from, lastMove.to)

    if (lastMove.flags.includes('k') || lastMove.flags.includes('q')) {
      const rank = lastMove.color === 'w' ? '1' : '8'
      const rookFrom = (lastMove.flags.includes('k') ? 'h' : 'a') + rank as Square
      const rookTo = (lastMove.flags.includes('k') ? 'f' : 'd') + rank as Square
      const rookRoot = pieceRootsRef.current.find(root => root.name === 'piece-' + rookTo)
      if (rookRoot) animateRoot(rookRoot, rookFrom, rookTo)
    }

    if (lastMove.captured) {
      const impact = MeshBuilder.CreateTorus('capture-impact', { diameter: 0.78, thickness: 0.065, tessellation: 40 }, scene)
      impact.position.copyFrom(squarePosition(lastMove.to, 0.13))
      const impactMaterial = new StandardMaterial('capture-impact-material', scene)
      impactMaterial.diffuseColor = new Color3(0.32, 0.78, 1)
      impactMaterial.emissiveColor = new Color3(0.12, 0.48, 1)
      impactMaterial.alpha = 0.92
      impact.material = impactMaterial
      const pulse = new Animation('capture-pulse', 'scaling', 60, Animation.ANIMATIONTYPE_VECTOR3, Animation.ANIMATIONLOOPMODE_CONSTANT)
      pulse.setKeys([{ frame: 0, value: new Vector3(0.18, 0.18, 0.18) }, { frame: 28, value: new Vector3(2.05, 2.05, 2.05) }])
      const fade = new Animation('capture-fade', 'alpha', 60, Animation.ANIMATIONTYPE_FLOAT, Animation.ANIMATIONLOOPMODE_CONSTANT)
      fade.setKeys([{ frame: 0, value: 0.92 }, { frame: 28, value: 0 }])
      scene.beginDirectAnimation(impact, [pulse], 0, 28, false, 1, () => {
        impact.dispose()
        impactMaterial.dispose()
      })
      scene.beginDirectAnimation(impactMaterial, [fade], 0, 28, false)

      const innerImpact = MeshBuilder.CreateTorus('capture-inner-impact', { diameter: 0.42, thickness: 0.035, tessellation: 32 }, scene)
      innerImpact.position.copyFrom(squarePosition(lastMove.to, 0.15))
      const innerMaterial = new StandardMaterial('capture-inner-material', scene)
      innerMaterial.diffuseColor = new Color3(0.72, 0.9, 1)
      innerMaterial.emissiveColor = new Color3(0.28, 0.62, 1)
      innerMaterial.alpha = 0.8
      innerImpact.material = innerMaterial
      const innerPulse = new Animation('capture-inner-pulse', 'scaling', 60, Animation.ANIMATIONTYPE_VECTOR3, Animation.ANIMATIONLOOPMODE_CONSTANT)
      innerPulse.setKeys([{ frame: 0, value: new Vector3(0.2, 0.2, 0.2) }, { frame: 20, value: new Vector3(1.5, 1.5, 1.5) }])
      const innerFade = new Animation('capture-inner-fade', 'alpha', 60, Animation.ANIMATIONTYPE_FLOAT, Animation.ANIMATIONLOOPMODE_CONSTANT)
      innerFade.setKeys([{ frame: 0, value: 0.8 }, { frame: 20, value: 0 }])
      scene.beginDirectAnimation(innerImpact, [innerPulse], 0, 20, false, 1, () => {
        innerImpact.dispose()
        innerMaterial.dispose()
      })
      scene.beginDirectAnimation(innerMaterial, [innerFade], 0, 20, false)
    }
  }, [lastMove, sceneReady, pieces])

  useEffect(() => {
    if (!sceneReady) return
    squareMeshesRef.current.forEach((mesh, square) => {
      const active = selected === square || legalTargets.includes(square)
      mesh.renderOutline = active
      mesh.outlineColor = checkSquare === square ? new Color3(1, 0.18, 0.22) : selected === square ? new Color3(0.22, 0.58, 1) : new Color3(0.35, 0.9, 0.62)
      mesh.outlineWidth = 0.06
    })
    pieceRootsRef.current.forEach(root => {
      root.getChildMeshes().forEach(mesh => {
        const square = mesh.metadata?.square as Square | undefined
        const active = square === selected || (square ? legalTargets.includes(square) : false)
        mesh.renderOutline = active
        mesh.outlineColor = checkSquare === square ? new Color3(1, 0.18, 0.22) : square === selected ? new Color3(0.22, 0.58, 1) : new Color3(0.35, 0.9, 0.62)
        mesh.outlineWidth = 0.07
      })
    })
  }, [selected, legalTargets, sceneReady, pieces, checkSquare])

  return (
    <div className="arena-3d">
      <canvas ref={canvasRef} className="arena-canvas" aria-label="Etkileşimli 3D satranç arenası" />
      <div className="arena-state" aria-live="polite">{assetState}</div>
      <div className="camera-modes" role="group" aria-label="Kamera modu">
        <button className={cameraMode === 'free' ? 'camera-mode active' : 'camera-mode'} onClick={() => onCameraModeChange('free')}>SERBEST</button>
        <button className={cameraMode === 'follow' ? 'camera-mode active' : 'camera-mode'} onClick={() => onCameraModeChange('follow')}>TAKİP</button>
        <button className={cameraMode === 'cinematic' ? 'camera-mode active' : 'camera-mode'} onClick={() => onCameraModeChange('cinematic')}>SİNEMATİK</button>
      </div>
      <div className="arena-tip">TAŞA DOKUN · HEDEF KAREYE DOKUN <span>•</span> SÜRÜKLE · KAMERAYI DÖNDÜR</div>
    </div>
  )
}
