import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { CSS3DRenderer } from 'three/addons/renderers/CSS3DRenderer.js'
import { camera as cameraSettings, quality } from '../config/settings.js'
import { base } from '../config/palette.js'

const finishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uWarp: { value: 0 },
    uGrain: { value: quality.grain },
    uVignette: { value: quality.vignette },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uWarp, uGrain, uVignette;
    varying vec2 vUv;
    void main(){
      vec2 d = vUv - .5;
      float r2 = dot(d, d);
      // Separación de color solo durante el viaje entre espacios
      vec2 shift = d * r2 * uWarp * .05;
      vec3 c = vec3(
        texture2D(tDiffuse, vUv - shift).r,
        texture2D(tDiffuse, vUv).g,
        texture2D(tDiffuse, vUv + shift).b);
      c *= 1. - uVignette * smoothstep(.12, .75, r2 * 1.5);
      float g = fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5;
      c += g * uGrain * (.35 + c);
      gl_FragColor = vec4(max(c, 0.), 1.);
    }`,
}

/** Renderizado: WebGL para la escena y CSS3D para los paneles, con la misma cámara. */
export class Stage {
  constructor(canvas, panelLayer) {
    this.canvas = canvas
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(base.abyss)
    this.panelScene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(
      cameraSettings.fov,
      1,
      cameraSettings.near,
      cameraSettings.far,
    )
    // uPixels convierte tamaño en la escena a píxeles para dibujar los puntos
    this.sharedUniforms = { uPixels: { value: 1000 } }

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
    })
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.renderer.toneMappingExposure = 1.08

    this.css = new CSS3DRenderer({ element: panelLayer })
    // Si el navegador desplaza la capa al enfocar un panel, se la devuelve a su lugar
    panelLayer.addEventListener('scroll', () => panelLayer.scrollTo(0, 0))

    const target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: 4,
    })
    this.composer = new EffectComposer(this.renderer, target)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(1, 1),
      quality.bloomStrength,
      quality.bloomRadius,
      quality.bloomThreshold,
    )
    this.composer.addPass(this.bloom)
    this.finish = new ShaderPass(finishShader)
    this.composer.addPass(this.finish)
    this.composer.addPass(new OutputPass())

    this.pixelRatio = Math.min(window.devicePixelRatio, quality.maxPixelRatio)
    this.frame = { time: 0, count: 0 }
    // Desplazamiento del encuadre, en fracción de pantalla
    this.offset = { x: 0, y: 0 }
    this.resize()
  }

  get tanHalfFov() {
    return Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))
  }

  resize() {
    this.width = window.innerWidth
    this.height = window.innerHeight
    this.aspect = this.width / this.height
    this.camera.aspect = this.aspect
    this.renderer.setPixelRatio(this.pixelRatio)
    this.renderer.setSize(this.width, this.height, false)
    this.composer.setPixelRatio(this.pixelRatio)
    this.composer.setSize(this.width, this.height)
    this.css.setSize(this.width, this.height)
    this.camera.updateProjectionMatrix()
    this.sharedUniforms.uPixels.value =
      (this.height * this.pixelRatio) / (2 * this.tanHalfFov)
  }

  /** Baja o sube la resolución según los cuadros por segundo reales. */
  #adapt(dt) {
    this.elapsed = (this.elapsed ?? 0) + dt
    // Los primeros segundos compilan shaders: no sirven para medir
    if (this.elapsed < 4) return
    this.frame.time += dt
    this.frame.count++
    // Una pausa aislada (cambio de pestaña, carga) invalida la medición
    if (dt > 0.1) this.frame.hitch = true
    if (this.frame.time < 2.5) return
    const fps = this.frame.count / this.frame.time
    const valid = !this.frame.hitch
    this.frame = { time: 0, count: 0 }
    if (!valid) return
    const max = Math.min(window.devicePixelRatio, quality.maxPixelRatio)
    let next = this.pixelRatio
    if (fps < 42) {
      next = Math.max(quality.minPixelRatio, next * 0.84)
      this.goodWindows = 0
    } else if (fps > 57) {
      // Vuelve a subir después de varias mediciones seguidas con margen
      this.goodWindows = (this.goodWindows ?? 0) + 1
      if (this.goodWindows >= 3) {
        next = Math.min(max, next * 1.1)
        this.goodWindows = 0
      }
    }
    if (Math.abs(next - this.pixelRatio) > 0.02) {
      this.pixelRatio = next
      this.resize()
    }
  }

  /** Ubica un punto 3D en la pantalla. Devuelve también su profundidad. */
  project(point, out) {
    out.copy(point).applyMatrix4(this.camera.matrixWorldInverse)
    const depth = -out.z
    out.applyMatrix4(this.camera.projectionMatrix)
    return {
      x: (out.x * 0.5 + 0.5) * this.width,
      y: (-out.y * 0.5 + 0.5) * this.height,
      depth,
      // Píxeles por unidad a esa distancia
      scale: this.height / (2 * this.tanHalfFov * Math.max(depth, 0.1)),
    }
  }

  render(dt, warp) {
    this.#adapt(dt)
    const { x, y } = this.offset
    if (Math.abs(x) > 0.0005 || Math.abs(y) > 0.0005) {
      this.camera.setViewOffset(
        this.width,
        this.height,
        x * this.width,
        y * this.height,
        this.width,
        this.height,
      )
    } else if (this.camera.view?.enabled) {
      this.camera.clearViewOffset()
    }
    this.camera.updateMatrixWorld()
    this.finish.uniforms.uTime.value += dt
    this.finish.uniforms.uWarp.value = warp
    this.composer.render(dt)
    this.css.render(this.panelScene, this.camera)
  }
}
