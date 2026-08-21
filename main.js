const THREE_URL = "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
const THREE_READY = import(THREE_URL);

const DEFAULTS = {
  particleCount: 360,
  trailLength: 40,
  flowSpeed: 0.38,
  pointerStrength: 0.7,
  trailOpacity: 0.56,
  transparent: true,
};

export async function createEntangledField(element, options = {}) {
  if (!(element instanceof HTMLElement)) throw new TypeError("createEntangledField expects an HTMLElement");
  const THREE = await THREE_READY;
  return new EntangledField(element, THREE, { ...DEFAULTS, ...options });
}

class EntangledField {
  constructor(element, THREE, options) {
    this.element = element;
    this.THREE = THREE;
    this.options = options;
    this.count = Math.max(160, Math.floor(options.particleCount));
    this.impressionSlots = 10;
    this.clock = new THREE.Clock();
    this.pointer = new THREE.Vector2(10, 10);
    this.pointerWorld = new THREE.Vector3(10, 10, 10);
    this.cameraTarget = new THREE.Vector2();
    this.raycaster = new THREE.Raycaster();
    this.interactionPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    this.temp = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.dragging = false;
    this.burstStrength = 0;
    this.interactionEnergy = 0;
    this.captureClock = 0;
    this.captureEvery = 3;
    this.destroyed = false;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    this.camera.position.set(0, 0, 6.4);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: options.transparent, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.45));
    this.renderer.setClearColor(0x080909, options.transparent ? 0 : 1);
    this.element.replaceChildren(this.renderer.domElement);
    this.renderer.domElement.setAttribute("aria-label", "可互动尘埃粒子场");

    this.buildParticles();
    this.bindEvents();
    this.resize();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.element);
    this.animate();
  }

  buildParticles() {
    const { THREE } = this;
    const count = this.count;
    this.positions = new Float32Array(count * 3);
    this.base = new Float32Array(count * 3);
    this.velocity = new Float32Array(count * 3);
    this.seeds = new Float32Array(count * 4);

    for (let i = 0; i < count; i++) {
      const y = Math.random() * 2 - 1;
      const theta = Math.random() * Math.PI * 2;
      const radial = Math.sqrt(Math.max(0, 1 - y * y));
      const organic = 1 + Math.sin(theta * 2.1 + y * 5.4) * .1 + Math.cos(theta * 5.7 - y * 3.2) * .06;
      const radius = (.42 + Math.pow(Math.random(), .42) * 1.02) * organic;
      const j = i * 3;
      this.positions[j] = this.base[j] = Math.cos(theta) * radial * radius;
      this.positions[j + 1] = this.base[j + 1] = y * radius;
      this.positions[j + 2] = this.base[j + 2] = Math.sin(theta) * radial * radius;
      for (let k = 0; k < 4; k++) this.seeds[i * 4 + k] = Math.random();
    }

    this.buildCurrentPoints(THREE);
    this.buildDustImpressions(THREE);
    this.buildImpressionLines(THREE);
    this.buildCoreLines(THREE);
    this.buildAmbientDust(THREE);
    this.buildHaze(THREE);
  }

  buildCurrentPoints(THREE) {
    const geometry = new THREE.BufferGeometry();
    this.pointPosition = new THREE.BufferAttribute(this.positions, 3);
    geometry.setAttribute("position", this.pointPosition);
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(this.seeds, 4));
    this.pointMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: { uPixelRatio: { value: this.renderer.getPixelRatio() }, uPointer: { value: new THREE.Vector3(10, 10, 10) }, uEnergy: { value: 0 } },
      vertexShader: `attribute vec4 aSeed;uniform float uPixelRatio;uniform vec3 uPointer;uniform float uEnergy;varying float vAlpha;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);float local=exp(-distance(position,uPointer)*1.35)*uEnergy;float depth=clamp(5.6/(-mv.z),.22,1.2);gl_Position=projectionMatrix*mv;gl_PointSize=(.7+aSeed.y*1.7+local*2.)*uPixelRatio*(9./-mv.z);vAlpha=(.14+aSeed.z*.3+local*.25)*depth;}`,
      fragmentShader: `varying float vAlpha;void main(){float d=distance(gl_PointCoord,vec2(.5));float soft=1.-smoothstep(.08,.5,d);gl_FragColor=vec4(.68,.67,.63,soft*vAlpha);}`,
    });
    this.points = new THREE.Points(geometry, this.pointMaterial);
    this.scene.add(this.points);
  }

  buildDustImpressions(THREE) {
    const count = this.count * this.impressionSlots;
    const positions = new Float32Array(count * 3);
    const ages = new Float32Array(count);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < this.count; i++) {
      const source = i * 3;
      for (let k = 0; k < this.impressionSlots; k++) {
        const n = i * this.impressionSlots + k;
        const j = n * 3;
        positions[j] = this.positions[source];
        positions[j + 1] = this.positions[source + 1];
        positions[j + 2] = this.positions[source + 2];
        ages[n] = 1;
        for (let s = 0; s < 4; s++) seeds[n * 4 + s] = Math.random();
      }
    }
    const geometry = new THREE.BufferGeometry();
    this.impressionPosition = new THREE.BufferAttribute(positions, 3);
    this.impressionAge = new THREE.BufferAttribute(ages, 1);
    geometry.setAttribute("position", this.impressionPosition);
    geometry.setAttribute("aAge", this.impressionAge);
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
    this.impressionMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: this.renderer.getPixelRatio() }, uOpacity: { value: this.options.trailOpacity } },
      vertexShader: `attribute float aAge;attribute vec4 aSeed;uniform float uTime;uniform float uPixelRatio;varying float vAlpha;void main(){float age=clamp(aAge,0.,1.);float phase=uTime*(.07+aSeed.x*.1)+aSeed.y*21.;vec3 p=position;float diffuse=age*age;p+=vec3(sin(phase)*.026,cos(phase*1.17)*.026,sin(phase*.83)*.026)*diffuse;vec4 mv=modelViewMatrix*vec4(p,1.);float depth=clamp(5.6/(-mv.z),.18,1.15);gl_Position=projectionMatrix*mv;gl_PointSize=(.55+aSeed.z*1.3+age*(.9+aSeed.w*1.7))*uPixelRatio*(9./-mv.z);vAlpha=pow(1.-age,1.65)*(.055+aSeed.w*.16)*depth;}`,
      fragmentShader: `uniform float uOpacity;varying float vAlpha;void main(){float d=distance(gl_PointCoord,vec2(.5));float soft=1.-smoothstep(.04,.5,d);gl_FragColor=vec4(.62,.61,.58,soft*vAlpha*uOpacity);}`,
    });
    this.impressions = new THREE.Points(geometry, this.impressionMaterial);
    this.scene.add(this.impressions);
    this.impressionCursor = new Uint8Array(this.count);
  }

  buildImpressionLines(THREE) {
    const segmentCount = this.count * (this.impressionSlots - 1);
    const positions = new Float32Array(segmentCount * 2 * 3);
    const ages = new Float32Array(segmentCount * 2);
    const seeds = new Float32Array(segmentCount * 2);
    for (let i = 0; i < this.count; i++) {
      for (let k = 0; k < this.impressionSlots - 1; k++) {
        const out = (i * (this.impressionSlots - 1) + k) * 2;
        seeds[out] = seeds[out + 1] = this.seeds[i * 4 + 3];
      }
    }
    const geometry = new THREE.BufferGeometry();
    this.impressionLinePosition = new THREE.BufferAttribute(positions, 3);
    this.impressionLineAge = new THREE.BufferAttribute(ages, 1);
    geometry.setAttribute("position", this.impressionLinePosition);
    geometry.setAttribute("aAge", this.impressionLineAge);
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    this.impressionLineMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: this.options.trailOpacity * 1.15 } },
      vertexShader: `attribute float aAge;attribute float aSeed;uniform float uTime;varying float vAge;varying float vSeed;void main(){vAge=aAge;vSeed=aSeed;vec3 p=position;float phase=uTime*(.08+aSeed*.06)+aAge*8.;p+=vec3(sin(phase)*.008,cos(phase*1.2)*.008,sin(phase*.86)*.008)*(aAge*.6);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
      fragmentShader: `uniform float uOpacity;varying float vAge;varying float vSeed;void main(){float fade=pow(max(0.,1.-vAge),1.18);float variation=.58+fract(sin(vSeed*73.1)*43758.5)*.28;vec3 paper=vec3(.78,.77,.73);gl_FragColor=vec4(paper,fade*variation*uOpacity);}`,
    });
    this.impressionLines = new THREE.LineSegments(geometry, this.impressionLineMaterial);
    this.scene.add(this.impressionLines);
    this.writeImpressionLines();
  }

  buildCoreLines(THREE) {
    const lineCount = 42;
    const pointsPerLine = 28;
    const segmentCount = lineCount * (pointsPerLine - 1);
    const positions = new Float32Array(segmentCount * 2 * 3);
    const ages = new Float32Array(segmentCount * 2);
    const seeds = new Float32Array(segmentCount * 2);
    for (let i = 0; i < lineCount; i++) {
      const seed = Math.random();
      const phase = Math.random() * Math.PI * 2;
      let x = (Math.random() - .5) * .34;
      let y = (Math.random() - .5) * .34;
      let z = (Math.random() - .5) * .22;
      let vx = (Math.random() - .5) * .025;
      let vy = (Math.random() - .5) * .025;
      let vz = (Math.random() - .5) * .018;
      const path = new Float32Array(pointsPerLine * 3);
      for (let k = 0; k < pointsPerLine; k++) {
        const j = k * 3;
        path[j] = x;
        path[j + 1] = y;
        path[j + 2] = z;
        const t = k / (pointsPerLine - 1);
        const swirl = Math.sin(t * 9 + phase) * .018;
        vx = vx * .82 + Math.sin(t * 13 + phase * 1.7) * .018 + (-x * .026 - y * swirl);
        vy = vy * .82 + Math.cos(t * 11 + phase * .8) * .018 + (-y * .026 + x * swirl);
        vz = vz * .82 + Math.sin(t * 15 + phase * .55) * .012 - z * .03;
        x += vx; y += vy; z += vz;
        const limit = Math.sqrt(x * x + y * y + z * z);
        if (limit > .56) {
          const scale = .56 / limit;
          x *= scale; y *= scale; z *= scale;
        }
      }
      for (let k = 0; k < pointsPerLine - 1; k++) {
        const pair = (i * (pointsPerLine - 1) + k) * 2;
        const a = k * 3;
        const b = (k + 1) * 3;
        const out = pair * 3;
        positions[out] = path[a]; positions[out + 1] = path[a + 1]; positions[out + 2] = path[a + 2];
        positions[out + 3] = path[b]; positions[out + 4] = path[b + 1]; positions[out + 5] = path[b + 2];
        ages[pair] = ages[pair + 1] = k / (pointsPerLine - 1);
        seeds[pair] = seeds[pair + 1] = seed;
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aAge", new THREE.BufferAttribute(ages, 1));
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
    this.coreMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uOpacity: { value: .16 } },
      vertexShader: `attribute float aAge;attribute float aSeed;uniform float uTime;varying float vAge;varying float vSeed;void main(){vAge=aAge;vSeed=aSeed;vec3 p=position;float wave=uTime*.12;p+=vec3(sin(wave)*.003,cos(wave*.8)*.003,sin(wave*.7)*.002);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
      fragmentShader: `uniform float uOpacity;varying float vAge;varying float vSeed;void main(){float fade=.75+.25*(1.-vAge);float variation=.7+.3*fract(sin(vSeed*81.3)*43758.5);gl_FragColor=vec4(.82,.8,.75,fade*variation*uOpacity);}`,
    });
    this.coreLines = new THREE.LineSegments(geometry, this.coreMaterial);
    this.coreLines.scale.setScalar(1.7);
    this.scene.add(this.coreLines);
  }

  writeImpressionLines() {
    const positions = this.impressionPosition.array;
    const ages = this.impressionAge.array;
    const linePositions = this.impressionLinePosition.array;
    const lineAges = this.impressionLineAge.array;
    for (let i = 0; i < this.count; i++) {
      const base = i * this.impressionSlots;
      const lineBase = i * (this.impressionSlots - 1) * 2;
      const oldest = this.impressionCursor[i];
      for (let k = 0; k < this.impressionSlots - 1; k++) {
        const a = base + ((oldest + k) % this.impressionSlots);
        const b = base + ((oldest + k + 1) % this.impressionSlots);
        const out = (lineBase + k * 2) * 3;
        linePositions[out] = positions[a * 3];
        linePositions[out + 1] = positions[a * 3 + 1];
        linePositions[out + 2] = positions[a * 3 + 2];
        linePositions[out + 3] = positions[b * 3];
        linePositions[out + 4] = positions[b * 3 + 1];
        linePositions[out + 5] = positions[b * 3 + 2];
        lineAges[lineBase + k * 2] = ages[a];
        lineAges[lineBase + k * 2 + 1] = ages[b];
      }
    }
    this.impressionLinePosition.needsUpdate = true;
    this.impressionLineAge.needsUpdate = true;
  }

  buildAmbientDust(THREE) {
    const count = 600;
    const positions = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 2 - 1);
      const radius = Math.pow(Math.random(), .42) * 1.55;
      const j = i * 3;
      positions[j] = Math.sin(phi) * Math.cos(theta) * radius;
      positions[j + 1] = Math.cos(phi) * radius;
      positions[j + 2] = Math.sin(phi) * Math.sin(theta) * radius;
      for (let k = 0; k < 4; k++) seeds[i * 4 + k] = Math.random();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
    this.ambientMaterial = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.NormalBlending,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: this.renderer.getPixelRatio() } },
      vertexShader: `attribute vec4 aSeed;uniform float uTime;uniform float uPixelRatio;varying float vAlpha;void main(){vec3 p=position;float phase=uTime*(.035+aSeed.x*.06)+aSeed.y*19.;p+=vec3(sin(phase)*.012,cos(phase*1.13)*.012,sin(phase*.79)*.012);vec4 mv=modelViewMatrix*vec4(p,1.);float depth=clamp(5.6/(-mv.z),.16,1.05);gl_Position=projectionMatrix*mv;gl_PointSize=(.45+aSeed.z*1.15)*uPixelRatio*(9./-mv.z);vAlpha=(.03+aSeed.w*.11)*depth;}`,
      fragmentShader: `varying float vAlpha;void main(){float d=distance(gl_PointCoord,vec2(.5));float soft=1.-smoothstep(.08,.5,d);gl_FragColor=vec4(.58,.57,.54,soft*vAlpha);}`,
    });
    this.ambientDust = new THREE.Points(geometry, this.ambientMaterial);
    this.scene.add(this.ambientDust);
  }

  buildHaze(THREE) {
    const geometry = new THREE.SphereGeometry(1.52, 24, 16);
    this.hazeMaterial = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.NormalBlending,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `varying vec3 vLocal;void main(){vLocal=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `uniform float uTime;varying vec3 vLocal;void main(){float r=length(vLocal)/1.52;float n=.5+.5*sin(vLocal.x*4.7+vLocal.y*3.1+uTime*.06)+.2*sin(vLocal.z*8.-uTime*.04);float veil=smoothstep(1.,.2,r);gl_FragColor=vec4(.46,.45,.42,(.002+max(0.,n)*.003)*veil);}`,
    });
    this.haze = new THREE.Mesh(geometry, this.hazeMaterial);
    this.scene.add(this.haze);
  }

  captureImpressions() {
    for (let i = 0; i < this.count; i++) {
      const slot = this.impressionCursor[i];
      const n = i * this.impressionSlots + slot;
      const source = i * 3;
      const target = n * 3;
      this.impressionPosition.array[target] = this.positions[source];
      this.impressionPosition.array[target + 1] = this.positions[source + 1];
      this.impressionPosition.array[target + 2] = this.positions[source + 2];
      this.impressionAge.array[n] = 0;
      this.impressionCursor[i] = (slot + 1) % this.impressionSlots;
    }
    this.impressionPosition.needsUpdate = true;
    this.impressionAge.needsUpdate = true;
    this.writeImpressionLines();
  }

  bindEvents() {
    this.onPointerMove = (event) => this.updatePointer(event);
    this.onPointerDown = (event) => { this.dragging = true; this.burstStrength = 1; this.updatePointer(event); };
    this.onPointerUp = () => { this.dragging = false; };
    this.onPointerLeave = () => { this.pointer.set(10, 10); this.pointerWorld.set(10, 10, 10); this.cameraTarget.set(0, 0); };
    this.renderer.domElement.addEventListener("pointermove", this.onPointerMove);
    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerleave", this.onPointerLeave);
    window.addEventListener("pointerup", this.onPointerUp);
  }

  updatePointer(event) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.cameraTarget.set(this.pointer.x, this.pointer.y);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.raycaster.ray.intersectPlane(this.interactionPlane, this.pointerWorld);
    this.pointerWorld.multiplyScalar(.92);
  }

  resize() {
    const width = Math.max(1, this.element.clientWidth);
    const height = Math.max(1, this.element.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.position.z = width < 600 ? 5.9 : 6.4;
    this.camera.updateProjectionMatrix();
    const ratio = this.renderer.getPixelRatio();
    this.pointMaterial.uniforms.uPixelRatio.value = ratio;
    this.impressionMaterial.uniforms.uPixelRatio.value = ratio;
    this.impressionLineMaterial.uniforms.uTime.value = this.clock.elapsedTime;
    this.ambientMaterial.uniforms.uPixelRatio.value = ratio;
  }

  updateOptions(next = {}) {
    this.options = { ...this.options, ...next };
    if (Number.isFinite(next.trailOpacity)) {
      this.impressionMaterial.uniforms.uOpacity.value = next.trailOpacity;
      this.impressionLineMaterial.uniforms.uOpacity.value = next.trailOpacity * 1.15;
    }
  }

  reset() {
    this.burstStrength = 0;
    this.interactionEnergy = 0;
    this.positions.set(this.base);
    this.velocity.fill(0);
    this.impressionAge.array.fill(1);
    this.impressionAge.needsUpdate = true;
    this.writeImpressionLines();
    this.pointPosition.needsUpdate = true;
  }

  animate() {
    if (this.destroyed) return;
    requestAnimationFrame(() => this.animate());
    const dt = Math.min(this.clock.getDelta() * 60, 1.6);
    const time = this.clock.elapsedTime;
    const { count, positions: p, velocity, seeds } = this;
    const speed = this.options.flowSpeed;
    const breath = Math.sin(time * .38) * .008;
    this.burstStrength = Math.max(0, this.burstStrength - .06 * dt);
    const desiredEnergy = this.pointerWorld.z < 5 ? (this.dragging ? 1 : .58) : 0;
    this.interactionEnergy += (desiredEnergy - this.interactionEnergy) * .08 * dt;
    const materialEnergy = Math.min(1.2, this.interactionEnergy + this.burstStrength * .6);
    this.pointMaterial.uniforms.uPointer.value.copy(this.pointerWorld);
    this.pointMaterial.uniforms.uEnergy.value = materialEnergy;
    this.impressionMaterial.uniforms.uTime.value = time;
    this.impressionLineMaterial.uniforms.uTime.value = time;
    this.coreMaterial.uniforms.uTime.value = time;
    this.ambientMaterial.uniforms.uTime.value = time;
    this.hazeMaterial.uniforms.uTime.value = time;
    const collectiveAngle = time * speed * .045 + Math.sin(time * .14) * .035;
    const collectiveCos = Math.cos(collectiveAngle);
    const collectiveSin = Math.sin(collectiveAngle);
    const collectiveX = Math.sin(time * .16 * Math.max(speed, .45)) * .025;
    const collectiveY = Math.cos(time * .13 * Math.max(speed, .45)) * .016;
    const collectiveZ = Math.sin(time * .11 * Math.max(speed, .45) + 1.4) * .022;
    const collectiveScale = 1 + Math.sin(time * .32) * .009;
    this.coreLines.rotation.y = collectiveAngle;
    this.coreLines.rotation.x = Math.sin(time * .12) * .018;
    this.coreLines.position.set(collectiveX, collectiveY, collectiveZ);
    for (let i = 0; i < count; i++) {
      const j = i * 3;
      const sx = seeds[i * 4];
      const sy = seeds[i * 4 + 1];
      const sz = seeds[i * 4 + 2];
      const sw = seeds[i * 4 + 3];
      this.temp.set(p[j], p[j + 1], p[j + 2]);
      const baseX = this.base[j] * collectiveScale;
      const baseY = this.base[j + 1] * collectiveScale;
      const baseZ = this.base[j + 2] * collectiveScale;
      this.target.set(
        baseX * collectiveCos - baseZ * collectiveSin + collectiveX,
        baseY + collectiveY,
        baseX * collectiveSin + baseZ * collectiveCos + collectiveZ,
      );
      const sharedWave = Math.sin(time * .18 + baseY * 1.7 + sx * 2.2) * .004;
      const localWobble = .00035 + sw * .0008;
      this.target.x += sharedWave * baseY + Math.sin(time * .19 + sy * 6) * localWobble;
      this.target.y += Math.cos(time * .2 + baseZ * 1.5 + sz * 3) * localWobble;
      this.target.z += sharedWave * baseX + Math.sin(time * .17 + sx * 7) * localWobble;
      velocity[j] += (this.target.x - p[j]) * .007 * dt - velocity[j] * .052 * dt;
      velocity[j + 1] += (this.target.y - p[j + 1]) * .007 * dt - velocity[j + 1] * .052 * dt;
      velocity[j + 2] += (this.target.z - p[j + 2]) * .007 * dt - velocity[j + 2] * .052 * dt;
      if (this.pointerWorld.z < 5) {
        const dx = p[j] - this.pointerWorld.x;
        const dy = p[j + 1] - this.pointerWorld.y;
        const dist2 = dx * dx + dy * dy + .14;
        const influence = Math.min(.012 / dist2, .022) * this.options.pointerStrength * (this.dragging ? 1.2 : .45);
        velocity[j] += (dx * influence - dy * influence * .4) * dt;
        velocity[j + 1] += (dy * influence + dx * influence * .4) * dt;
        if (this.burstStrength > 0) {
          const burst = Math.min(.007 / dist2, .01) * this.burstStrength;
          velocity[j] += dx * burst * dt;
          velocity[j + 1] += dy * burst * dt;
        }
      }
      const radius = Math.sqrt(p[j] ** 2 + p[j + 1] ** 2 + p[j + 2] ** 2);
      if (radius > 1.65) {
        const pull = (radius - 1.56) * .014;
        velocity[j] -= p[j] / radius * pull * dt;
        velocity[j + 1] -= p[j + 1] / radius * pull * dt;
        velocity[j + 2] -= p[j + 2] / radius * pull * dt;
      }
      const speedNow = Math.sqrt(velocity[j] ** 2 + velocity[j + 1] ** 2 + velocity[j + 2] ** 2);
      if (speedNow > .012) {
        const limit = .012 / speedNow;
        velocity[j] *= limit; velocity[j + 1] *= limit; velocity[j + 2] *= limit;
      }
      p[j] += velocity[j] * dt;
      p[j + 1] += velocity[j + 1] * dt;
      p[j + 2] += velocity[j + 2] * dt;
    }
    for (let i = 0; i < this.impressionAge.array.length; i++) this.impressionAge.array[i] = Math.min(1, this.impressionAge.array[i] + dt * .0015);
    this.captureClock += dt;
    if (this.captureClock >= this.captureEvery) {
      this.captureClock = 0;
      this.captureImpressions();
    } else {
      this.impressionAge.needsUpdate = true;
    }
    this.pointPosition.needsUpdate = true;
    this.camera.position.x += (this.cameraTarget.x * .08 - this.camera.position.x) * .02 * dt;
    this.camera.position.y += (this.cameraTarget.y * .06 - this.camera.position.y) * .02 * dt;
    this.camera.lookAt(0, 0, 0);
    this.renderer.render(this.scene, this.camera);
  }

  destroy() {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    this.renderer.domElement.removeEventListener("pointermove", this.onPointerMove);
    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerleave", this.onPointerLeave);
    window.removeEventListener("pointerup", this.onPointerUp);
    this.renderer.dispose();
    this.pointMaterial.dispose();
    this.impressionMaterial.dispose();
    this.impressionLineMaterial.dispose();
    this.coreMaterial.dispose();
    this.ambientMaterial.dispose();
    this.hazeMaterial.dispose();
    this.element.replaceChildren();
  }
}
