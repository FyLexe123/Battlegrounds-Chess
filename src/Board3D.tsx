import { useEffect, useRef, useState } from 'react'
import {
  ArcRotateCamera,
  Color3,
  Color4,
  DirectionalLight,
  Engine,
  HemisphericLight,
  MeshBuilder,
  Scene,
  ShadowGenerator,
  StandardMaterial,
  Vector3,
} from '@babylonjs/core'
import '@babylonjs/loaders/glTF'

type Board3DProps = { resetKey: number }

export default function Board3D({ resetKey }: Board3DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const cameraRef = useRef<ArcRotateCamera | null>(null)
  const [assetState, setAssetState] = useState('3D arena hazırlanıyor…')

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const engine = new Engine(canvas, true, {
      antialias: true,
      stencil: true,
      preserveDrawingBuffer: false,
    })
    const scene = new Scene(engine)
    scene.clearColor = new Color4(0.025, 0.04, 0.07, 1)

    const camera = new ArcRotateCamera(
      'arena-camera',
      -Math.PI / 2,
      1.12,
      13,
      Vector3.Zero(),
      scene,
    )
    camera.lowerRadiusLimit = 9
    camera.upperRadiusLimit = 22
    camera.wheelPrecision = 42
    camera.pinchDeltaPercentage = 0.012
    camera.panningSensibility = 0
    camera.inertia = 0.82
    camera.attachControl(canvas, true)
    cameraRef.current = camera

    const ambient = new HemisphericLight('arena-ambient', new Vector3(0, 1, 0), scene)
    ambient.intensity = 0.78
    ambient.diffuse = new Color3(0.72, 0.82, 1)
    ambient.groundColor = new Color3(0.12, 0.16, 0.24)

    const keyLight = new DirectionalLight(
      'arena-key-light',
      new Vector3(-0.55, -1, -0.45),
      scene,
    )
    keyLight.position = new Vector3(-7, 13, -8)
    keyLight.intensity = 2.1
    keyLight.shadowMinZ = 1
    keyLight.shadowMaxZ = 35

    const shadows = new ShadowGenerator(1024, keyLight)
    shadows.useBlurExponentialShadowMap = true
    shadows.blurKernel = 24
    shadows.setDarkness(0.32)

    const floor = MeshBuilder.CreateGround('arena-floor', {
      width: 160,
      height: 160,
    }, scene)
    floor.position.y = -0.43
    const floorMaterial = new StandardMaterial('arena-floor-material', scene)
    floorMaterial.diffuseColor = new Color3(0.025, 0.04, 0.065)
    floorMaterial.specularColor = new Color3(0.18, 0.24, 0.34)
    floor.material = floorMaterial
    floor.receiveShadows = true

    let disposed = false

    const addFallbackBoard = () => {
      const foundation = MeshBuilder.CreateBox('fallback-foundation', {
        width: 8.55,
        depth: 8.55,
        height: 0.3,
      }, scene)
      foundation.position.y = -0.18
      const baseMaterial = new StandardMaterial('fallback-base-material', scene)
      baseMaterial.diffuseColor = new Color3(0.025, 0.045, 0.075)
      baseMaterial.metallic = 0.65
      baseMaterial.roughness = 0.3
      foundation.material = baseMaterial
      shadows.addShadowCaster(foundation)

      for (let rank = 0; rank < 8; rank += 1) {
        for (let file = 0; file < 8; file += 1) {
          const tile = MeshBuilder.CreateBox(`fallback-square-${file}-${rank}`, {
            width: 0.99,
            depth: 0.99,
            height: 0.12,
          }, scene)
          tile.position.set(file - 3.5, 0.03, rank - 3.5)
          const material = new StandardMaterial(`fallback-material-${file}-${rank}`, scene)
          material.diffuseColor = (file + rank) % 2 === 0
            ? new Color3(0.62, 0.72, 0.84)
            : new Color3(0.055, 0.09, 0.15)
          material.specularColor = new Color3(0.28, 0.34, 0.42)
          tile.material = material
          tile.receiveShadows = true
          shadows.addShadowCaster(tile)
        }
      }
    }

    void (async () => {
      try {
        const { SceneLoader } = await import('@babylonjs/core')
        const imported = await SceneLoader.ImportMeshAsync(
          '',
          '/blender-output/',
          'starter-board.glb',
          scene,
        )
        if (disposed) return
        imported.meshes.forEach((mesh) => {
          mesh.receiveShadows = true
          if (mesh.getTotalVertices() > 0) shadows.addShadowCaster(mesh)
        })
        setAssetState('BLENDER MODELİ YÜKLENDİ')
      } catch (error) {
        if (disposed) return
        console.error('Starter board GLB could not be loaded:', error)
        addFallbackBoard()
        setAssetState('YEDEK 3D TAHTA · GLB YÜKLENEMEDİ')
      }
    })()

    engine.runRenderLoop(() => {
      if (!disposed) scene.render()
    })

    const resize = () => engine.resize()
    window.addEventListener('resize', resize)

    return () => {
      disposed = true
      window.removeEventListener('resize', resize)
      camera.detachControl()
      cameraRef.current = null
      scene.dispose()
      engine.dispose()
    }
  }, [])

  useEffect(() => {
    const camera = cameraRef.current
    if (!camera || resetKey === 0) return
    camera.alpha = -Math.PI / 2
    camera.beta = 1.12
    camera.radius = 13
    camera.setTarget(Vector3.Zero())
  }, [resetKey])

  return (
    <div className="arena-3d">
      <canvas ref={canvasRef} className="arena-canvas" aria-label="Etkileşimli 3D satranç arenası" />
      <div className="arena-state" aria-live="polite">{assetState}</div>
      <div className="arena-tip">SÜRÜKLE · DÖNDÜR <span>•</span> İKİ PARMAKLA YAKINLAŞTIR</div>
    </div>
  )
}
