import * as THREE from 'three';

export type GameState = 'menu' | 'playing' | 'gameover' | 'crashing';

export interface GameCallbacks {
  onScoreUpdate: (score: number, multiplier: number) => void;
  onGameOver: (score: number) => void;
  onShieldStatus: (active: boolean) => void;
  onMultiplierStatus: (active: boolean) => void;
}

interface Particle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
}

export class GameEngine {
  private container: HTMLElement;
  private callbacks: GameCallbacks;
  
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  
  private playerGroup!: THREE.Group;
  private playerBody!: THREE.Mesh;
  private playerHead!: THREE.Mesh;
  private shieldBubble!: THREE.Mesh;
  
  private gridHelper!: THREE.GridHelper;
  private starfield!: THREE.Points;
  
  private particleGeo = new THREE.BoxGeometry(0.15, 0.15, 0.15);
  private trailGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  
  private obstacles: THREE.Object3D[] = [];
  private bonuses: THREE.Object3D[] = [];
  private particles: Particle[] = [];
  
  private animationId: number | null = null;
  
  private state: GameState = 'menu';
  
  private score: number = 0;
  private speed: number = 0.5;
  private baseSpeed: number = 0.5;
  private timeScale: number = 1.0;
  private currentMultiplier: number = 1;
  private elapsedTime: number = 0;
  
  private laneWidth: number = 2;
  private currentLane: number = 0; // -1, 0, 1
  private targetX: number = 0;
  
  private isJumping: boolean = false;
  private jumpVelocity: number = 0;
  private gravity: number = -0.015;
  
  private isSliding: boolean = false;
  private slideTimer: number = 0;
  
  private shieldActive: boolean = false;
  private shieldTimer: number = 0;
  
  private multiplierActive: boolean = false;
  private multiplierTimer: number = 0;
  
  private cameraShakeIntensity: number = 0;
  private cameraBasePosition = new THREE.Vector3(0, 4, 6);
  
  private lastObstacleZ: number = -20;
  private lastBonusZ: number = -10;
  
  constructor(container: HTMLElement, callbacks: GameCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050a0f); // Dark space bg
    this.scene.fog = new THREE.FogExp2(0x050a0f, 0.02);
    
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    this.camera.position.copy(this.cameraBasePosition);
    this.camera.lookAt(0, 0, -10);
    
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.container.appendChild(this.renderer.domElement);
    
    this.initWorld();
    this.setupLights();
    
    window.addEventListener('resize', this.onWindowResize);
    window.addEventListener('keydown', this.onKeyDown);
    
    this.setupTouchControls();
    
    this.animate();
  }
  
  private initWorld() {
    // Player Robot
    this.playerGroup = new THREE.Group();
    
    const bodyGeo = new THREE.BoxGeometry(0.8, 1, 0.6);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x00ffcc, emissive: 0x00ffcc, emissiveIntensity: 0.2, roughness: 0.2, metalness: 0.8 });
    this.playerBody = new THREE.Mesh(bodyGeo, bodyMat);
    this.playerBody.position.y = 0.5;
    this.playerGroup.add(this.playerBody);
    
    const headGeo = new THREE.BoxGeometry(0.6, 0.5, 0.5);
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0.9 });
    this.playerHead = new THREE.Mesh(headGeo, headMat);
    this.playerHead.position.y = 1.3;
    this.playerGroup.add(this.playerHead);
    
    const eyeGeo = new THREE.BoxGeometry(0.15, 0.05, 0.1);
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x000000 });
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(-0.15, 1.35, -0.26);
    this.playerGroup.add(leftEye);
    
    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.15, 1.35, -0.26);
    this.playerGroup.add(rightEye);
    
    // Shield Bubble
    const shieldGeo = new THREE.SphereGeometry(1.2, 16, 16);
    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0x0088ff,
      transparent: true,
      opacity: 0.3,
      emissive: 0x0088ff,
      emissiveIntensity: 0.5,
      wireframe: true
    });
    this.shieldBubble = new THREE.Mesh(shieldGeo, shieldMat);
    this.shieldBubble.position.y = 0.8;
    this.shieldBubble.visible = false;
    this.playerGroup.add(this.shieldBubble);
    
    this.scene.add(this.playerGroup);
    
    // Grid / Road
    this.gridHelper = new THREE.GridHelper(200, 100, 0x00ffcc, 0x003344);
    this.gridHelper.position.y = 0;
    this.scene.add(this.gridHelper);
    
    // Starfield
    const starsGeo = new THREE.BufferGeometry();
    const starsCount = 1000;
    const posArray = new Float32Array(starsCount * 3);
    const sizeArray = new Float32Array(starsCount);
    const phaseArray = new Float32Array(starsCount);
    
    for(let i = 0; i < starsCount; i++) {
        posArray[i * 3] = (Math.random() - 0.5) * 200;
        posArray[i * 3 + 1] = (Math.random() - 0.5) * 200;
        posArray[i * 3 + 2] = (Math.random() - 0.5) * 200;
        sizeArray[i] = Math.random() * 2.0 + 0.5;
        phaseArray[i] = Math.random() * Math.PI * 2;
    }
    starsGeo.setAttribute('position', new THREE.BufferAttribute(posArray, 3));
    starsGeo.setAttribute('size', new THREE.BufferAttribute(sizeArray, 1));
    starsGeo.setAttribute('phase', new THREE.BufferAttribute(phaseArray, 1));
    
    const starsMat = new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 }
      },
      vertexShader: `
        uniform float time;
        attribute float size;
        attribute float phase;
        varying float vAlpha;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = size * (100.0 / -mvPosition.z);
          vAlpha = 0.2 + 0.8 * abs(sin(time * 1.5 + phase));
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        void main() {
          float dist = length(gl_PointCoord - vec2(0.5));
          if (dist > 0.5) discard;
          gl_FragColor = vec4(1.0, 1.0, 1.0, vAlpha * (1.0 - dist * 2.0));
        }
      `,
      transparent: true,
      depthWrite: false
    });
    this.starfield = new THREE.Points(starsGeo, starsMat);
    this.scene.add(this.starfield);
  }
  
  private setupLights() {
    const ambientLight = new THREE.AmbientLight(0x404040, 1.5);
    this.scene.add(ambientLight);
    
    const dirLight = new THREE.DirectionalLight(0xffffff, 1);
    dirLight.position.set(5, 10, 5);
    this.scene.add(dirLight);
    
    const pointLight = new THREE.PointLight(0x00ffcc, 2, 10);
    pointLight.position.set(0, 2, 0);
    this.playerGroup.add(pointLight);
  }
  
  private onWindowResize = () => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }
  
  private triggerDash(direction: number) {
    if (direction === -1 && this.currentLane > -1) {
      this.currentLane--;
      this.createParticles(this.playerGroup.position, 0x00ffcc, 8, 0.3);
    } else if (direction === 1 && this.currentLane < 1) {
      this.currentLane++;
      this.createParticles(this.playerGroup.position, 0x00ffcc, 8, 0.3);
    }
    this.targetX = this.currentLane * this.laneWidth;
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.state !== 'playing') return;
    
    switch (e.code) {
      case 'ArrowLeft':
      case 'KeyA':
        this.triggerDash(-1);
        break;
      case 'ArrowRight':
      case 'KeyD':
        this.triggerDash(1);
        break;
      case 'ArrowUp':
      case 'KeyW':
      case 'Space':
        if (!this.isJumping && !this.isSliding) {
          this.triggerJump();
        }
        break;
      case 'ArrowDown':
      case 'KeyS':
        if (!this.isJumping && !this.isSliding) {
          this.isSliding = true;
          this.slideTimer = 30;
          this.playerGroup.scale.y = 0.5;
          this.playerGroup.position.y = -0.25;
        }
        break;
    }
  }
  
  private touchStartX = 0;
  private touchStartY = 0;
  
  private setupTouchControls() {
    this.container.addEventListener('touchstart', (e) => {
      this.touchStartX = e.touches[0].clientX;
      this.touchStartY = e.touches[0].clientY;
    }, { passive: false });
    
    this.container.addEventListener('touchmove', (e) => {
      e.preventDefault();
    }, { passive: false });
    
    this.container.addEventListener('touchend', (e) => {
      if (this.state !== 'playing') return;
      
      const touchEndX = e.changedTouches[0].clientX;
      const touchEndY = e.changedTouches[0].clientY;
      
      const dx = touchEndX - this.touchStartX;
      const dy = touchEndY - this.touchStartY;
      
      if (Math.abs(dx) > Math.abs(dy)) {
        if (dx > 30) this.triggerDash(1);
        else if (dx < -30) this.triggerDash(-1);
      } else {
        if (dy < -30 && !this.isJumping && !this.isSliding) {
          this.triggerJump();
        } else if (dy > 30 && !this.isJumping && !this.isSliding) {
          this.isSliding = true;
          this.slideTimer = 30;
          this.playerGroup.scale.y = 0.5;
          this.playerGroup.position.y = -0.25;
        }
      }
    });
  }
  
  public startGame() {
    this.state = 'playing';
    this.score = 0;
    this.speed = this.baseSpeed;
    this.timeScale = 1.0;
    this.currentMultiplier = 1;
    this.currentLane = 0;
    this.targetX = 0;
    this.playerGroup.position.set(0, 0, 0);
    this.playerGroup.rotation.set(0, 0, 0);
    this.playerGroup.visible = true;
    this.isJumping = false;
    this.isSliding = false;
    this.playerGroup.scale.y = 1;
    
    this.shieldActive = false;
    this.multiplierActive = false;
    this.cameraShakeIntensity = 0;
    this.camera.position.copy(this.cameraBasePosition);
    this.callbacks.onShieldStatus(false);
    this.callbacks.onMultiplierStatus(false);
    
    (this.playerBody.material as THREE.MeshStandardMaterial).color.setHex(0x00ffcc);
    (this.playerBody.material as THREE.MeshStandardMaterial).emissive.setHex(0x00ffcc);
    
    this.obstacles.forEach(obs => this.scene.remove(obs));
    this.obstacles = [];
    this.bonuses.forEach(b => this.scene.remove(b));
    this.bonuses = [];
    this.particles.forEach(p => this.scene.remove(p.mesh));
    this.particles = [];
    
    this.lastObstacleZ = -20;
    this.lastBonusZ = -10;
  }
  
  private createWifiIcon(): THREE.Group {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0xffff00, emissive: 0xffff00, emissiveIntensity: 0.8 });
    
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), mat);
    dot.position.y = -0.3;
    group.add(dot);
    
    for (let i = 1; i <= 3; i++) {
      const curve = new THREE.Mesh(
        new THREE.TorusGeometry(0.25 * i, 0.08, 8, 16, Math.PI / 2),
        mat
      );
      curve.rotation.z = Math.PI / 4;
      curve.position.y = -0.3;
      group.add(curve);
    }
    
    return group;
  }

  private spawnObstacle() {
    const type = Math.random();
    let obs: THREE.Object3D;
    let yPos = 0.5;
    let isGap = false;
    let isMoving = false;
    let isSpinning = false;
    let moveSpeed = 0;
    let lane = Math.floor(Math.random() * 3) - 1;
    
    if (type < 0.15) {
      // Barrier
      const geo = new THREE.BoxGeometry(1.8, 1, 1);
      const mat = new THREE.MeshStandardMaterial({ color: 0xff3366, emissive: 0xff3366, emissiveIntensity: 0.4 });
      obs = new THREE.Mesh(geo, mat);
    } else if (type < 0.25) {
      // High Laser (Duck)
      const geo = new THREE.BoxGeometry(1.8, 0.2, 0.2);
      const mat = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 0.8 });
      obs = new THREE.Mesh(geo, mat);
      yPos = 1.2;
    } else if (type < 0.35) {
      // Low Laser (Jump)
      const geo = new THREE.BoxGeometry(1.8, 0.2, 0.2);
      const mat = new THREE.MeshStandardMaterial({ color: 0xffaa00, emissive: 0xffaa00, emissiveIntensity: 0.8 });
      obs = new THREE.Mesh(geo, mat);
      yPos = 0.3;
    } else if (type < 0.45) {
      // Moving Barrier
      obs = new THREE.Group();
      const geo = new THREE.BoxGeometry(1.2, 1, 1);
      const mat = new THREE.MeshStandardMaterial({ color: 0xcc33ff, emissive: 0xcc33ff, emissiveIntensity: 0.5 });
      const mesh = new THREE.Mesh(geo, mat);
      obs.add(mesh);
      
      // Visual indicator (arrows)
      const arrowGeo = new THREE.ConeGeometry(0.2, 0.4, 4);
      const arrowMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.8 });
      const arrowLeft = new THREE.Mesh(arrowGeo, arrowMat);
      arrowLeft.rotation.z = Math.PI / 2;
      arrowLeft.position.set(-0.7, 0, 0);
      const arrowRight = new THREE.Mesh(arrowGeo, arrowMat);
      arrowRight.rotation.z = -Math.PI / 2;
      arrowRight.position.set(0.7, 0, 0);
      obs.add(arrowLeft);
      obs.add(arrowRight);
      
      isMoving = true;
      moveSpeed = (Math.random() > 0.5 ? 1 : -1) * (0.02 + Math.random() * 0.03);
    } else if (type < 0.55) {
      // Spike Trap (on the ground)
      obs = new THREE.Group();
      const baseGeo = new THREE.BoxGeometry(1.8, 0.2, 1.8);
      const baseMat = new THREE.MeshStandardMaterial({ color: 0x444444, roughness: 0.8 });
      const base = new THREE.Mesh(baseGeo, baseMat);
      base.position.y = -0.4;
      obs.add(base);
      
      const spikeGeo = new THREE.ConeGeometry(0.15, 0.6, 4);
      const spikeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.8, roughness: 0.2 });
      for(let i = -0.6; i <= 0.6; i+=0.6) {
        for(let j = -0.6; j <= 0.6; j+=0.6) {
          const spike = new THREE.Mesh(spikeGeo, spikeMat);
          spike.position.set(i, 0, j);
          obs.add(spike);
        }
      }
      yPos = 0.5;
    } else if (type < 0.65) {
      // Floating Arch (Duck)
      obs = new THREE.Group();
      const pillarGeo = new THREE.BoxGeometry(0.3, 2, 0.3);
      const topGeo = new THREE.BoxGeometry(1.8, 0.3, 0.3);
      const mat = new THREE.MeshStandardMaterial({ color: 0x00ffff, emissive: 0x00ffff, emissiveIntensity: 0.5 });
      
      const leftPillar = new THREE.Mesh(pillarGeo, mat);
      leftPillar.position.set(-0.75, 1, 0);
      const rightPillar = new THREE.Mesh(pillarGeo, mat);
      rightPillar.position.set(0.75, 1, 0);
      const top = new THREE.Mesh(topGeo, mat);
      top.position.set(0, 2.15, 0);
      
      obs.add(leftPillar);
      obs.add(rightPillar);
      obs.add(top);
      yPos = 0; // Base is at 0, pillars go up to 2, top is at 2.15. Player ducks under top.
    } else if (type < 0.75) {
      // Low Wall (Jump)
      const geo = new THREE.BoxGeometry(1.8, 0.6, 0.4);
      const mat = new THREE.MeshStandardMaterial({ color: 0xff8800, emissive: 0xff8800, emissiveIntensity: 0.4 });
      obs = new THREE.Mesh(geo, mat);
      yPos = 0.3;
    } else if (type < 0.85) {
      // Gap in Floor (Jump)
      const geo = new THREE.BoxGeometry(1.8, 0.1, 2.5);
      const mat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x000000 });
      obs = new THREE.Mesh(geo, mat);
      yPos = -0.45;
      isGap = true;
    } else if (type < 0.95) {
      // Spinning Blade (Jump)
      obs = new THREE.Group();
      const centerGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.2, 16);
      const bladeGeo = new THREE.BoxGeometry(2.2, 0.05, 0.2);
      const centerMat = new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.8 });
      const bladeMat = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 0.6 });
      
      const center = new THREE.Mesh(centerGeo, centerMat);
      const blade1 = new THREE.Mesh(bladeGeo, bladeMat);
      const blade2 = new THREE.Mesh(bladeGeo, bladeMat);
      blade2.rotation.y = Math.PI / 2;
      
      obs.add(center);
      obs.add(blade1);
      obs.add(blade2);
      
      yPos = 0.2;
      isSpinning = true;
    } else {
      // Large Barrier (2 lanes)
      const geo = new THREE.BoxGeometry(3.8, 1, 1);
      const mat = new THREE.MeshStandardMaterial({ color: 0xff3366, emissive: 0xff3366, emissiveIntensity: 0.4 });
      obs = new THREE.Mesh(geo, mat);
      lane = Math.random() > 0.5 ? -0.5 : 0.5; // Centers between two lanes
    }
    
    obs.position.set(lane * this.laneWidth, yPos, this.lastObstacleZ - 15 - Math.random() * 15);
    obs.userData = { isGap, isMoving, moveSpeed, isSpinning };
    
    this.scene.add(obs);
    this.obstacles.push(obs);
    this.lastObstacleZ = obs.position.z;
  }
  
  private spawnBonus() {
    const type = Math.random() > 0.5 ? 'shield' : 'wifi';
    let bonus: THREE.Object3D;
    
    if (type === 'wifi') {
      bonus = this.createWifiIcon();
    } else {
      const geo = new THREE.OctahedronGeometry(0.5);
      const mat = new THREE.MeshStandardMaterial({ color: 0x0088ff, emissive: 0x0088ff, emissiveIntensity: 0.6 });
      bonus = new THREE.Mesh(geo, mat);
    }
    
    const lane = Math.floor(Math.random() * 3) - 1;
    bonus.position.set(lane * this.laneWidth, 1, this.lastBonusZ - 20 - Math.random() * 20);
    bonus.userData = { type };
    
    this.scene.add(bonus);
    this.bonuses.push(bonus);
    this.lastBonusZ = bonus.position.z;
  }
  
  private createParticles(position: THREE.Vector3, color: number, count: number = 20, speedMult: number = 1) {
    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.8, transparent: true });
    for (let i = 0; i < count; i++) {
      const particleMat = mat.clone();
      const mesh = new THREE.Mesh(this.particleGeo, particleMat);
      mesh.position.copy(position);
      const velocity = new THREE.Vector3(
        (Math.random() - 0.5) * 0.6 * speedMult,
        Math.random() * 0.6 * speedMult,
        (Math.random() - 0.5) * 0.6 * speedMult
      );
      this.scene.add(mesh);
      this.particles.push({ mesh, velocity, life: 1.0, maxLife: 1.0 });
    }
    mat.dispose();
  }
  
  private spawnTrailParticles() {
    let color = 0x00ffcc;
    if (this.shieldActive) color = 0x0088ff;
    else if (this.multiplierActive) color = 0xffff00;

    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.0, transparent: true });
    
    for (let i = 0; i < 2; i++) {
      const particleMat = mat.clone();
      const mesh = new THREE.Mesh(this.trailGeo, particleMat);
      
      mesh.position.copy(this.playerGroup.position);
      mesh.position.y += 0.4 + (Math.random() - 0.5) * 0.4; 
      mesh.position.x += (Math.random() - 0.5) * 0.5;
      mesh.position.z += 0.3; 
      
      const velocity = new THREE.Vector3(
        (Math.random() - 0.5) * 0.02,
        (Math.random() - 0.5) * 0.02,
        this.speed * 0.5 + Math.random() * 0.1 
      );
      
      this.scene.add(mesh);
      this.particles.push({ mesh, velocity, life: 0.8 + Math.random() * 0.2, maxLife: 1.0 });
    }
    mat.dispose();
  }
  
  private updateParticles() {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= 0.02 * this.timeScale;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        if (p.mesh.material instanceof THREE.Material) p.mesh.material.dispose();
        this.particles.splice(i, 1);
      } else {
        p.mesh.position.add(p.velocity.clone().multiplyScalar(this.timeScale));
        p.velocity.y -= 0.01 * this.timeScale; // gravity
        p.mesh.rotation.x += 0.1 * this.timeScale;
        p.mesh.rotation.y += 0.1 * this.timeScale;
        p.mesh.scale.setScalar(p.life);
        (p.mesh.material as THREE.Material).opacity = p.life;
      }
    }
  }
  
  private updatePlayer() {
    // Lateral movement
    this.playerGroup.position.x += (this.targetX - this.playerGroup.position.x) * 0.2 * this.timeScale;
    
    // Jumping
    if (this.isJumping) {
      this.playerGroup.position.y += this.jumpVelocity * this.timeScale;
      this.jumpVelocity += this.gravity * this.timeScale;
      
      // Jump animation: front flip
      this.playerGroup.rotation.x -= 0.15 * this.timeScale;
      
      if (this.playerGroup.position.y <= 0) {
        this.playerGroup.position.y = 0;
        this.isJumping = false;
        this.playerGroup.rotation.x = 0;
        this.createParticles(this.playerGroup.position, 0xaaaaaa, 15, 0.5);
        this.triggerCameraShake(0.08);
      }
    } else {
      this.playerGroup.rotation.x = 0;
    }
    
    // Sliding
    if (this.isSliding) {
      this.slideTimer -= this.timeScale;
      if (this.slideTimer <= 0) {
        this.isSliding = false;
        this.playerGroup.scale.y = 1;
        this.playerGroup.position.y = 0;
      }
    }
    
    // Powerups
    if (this.shieldActive) {
      this.shieldTimer -= this.timeScale;
      
      // Rotate and blink shield bubble
      this.shieldBubble.rotation.x += 0.05 * this.timeScale;
      this.shieldBubble.rotation.y += 0.05 * this.timeScale;
      
      if (this.shieldTimer < 60) {
        this.shieldBubble.visible = Math.floor(this.shieldTimer / 10) % 2 === 0;
      } else {
        this.shieldBubble.visible = true;
      }
      
      if (this.shieldTimer <= 0) {
        this.shieldActive = false;
        this.shieldBubble.visible = false;
        this.callbacks.onShieldStatus(false);
        (this.playerBody.material as THREE.MeshStandardMaterial).color.setHex(0x00ffcc);
        (this.playerBody.material as THREE.MeshStandardMaterial).emissive.setHex(0x00ffcc);
      }
    }
    
    if (this.multiplierActive) {
      this.multiplierTimer -= this.timeScale;
      if (this.multiplierTimer <= 0) {
        this.multiplierActive = false;
        this.currentMultiplier = 1;
        this.callbacks.onMultiplierStatus(false);
      }
    }
  }
  
  private triggerCameraShake(intensity: number) {
    this.cameraShakeIntensity = intensity;
  }

  private updateCamera() {
    if (this.cameraShakeIntensity > 0) {
      const offsetX = (Math.random() - 0.5) * this.cameraShakeIntensity;
      const offsetY = (Math.random() - 0.5) * this.cameraShakeIntensity;
      const offsetZ = (Math.random() - 0.5) * this.cameraShakeIntensity;
      
      this.camera.position.set(
        this.cameraBasePosition.x + offsetX,
        this.cameraBasePosition.y + offsetY,
        this.cameraBasePosition.z + offsetZ
      );
      
      this.cameraShakeIntensity *= 0.9; // Decay
      if (this.cameraShakeIntensity < 0.01) {
        this.cameraShakeIntensity = 0;
        this.camera.position.copy(this.cameraBasePosition);
      }
    }
  }

  private triggerJump() {
    this.isJumping = true;
    this.jumpVelocity = 0.3;
    this.createParticles(this.playerGroup.position, 0xffffff, 10, 0.5);
    this.triggerCameraShake(0.05);
  }

  private triggerCrash() {
    this.state = 'crashing';
    this.timeScale = 0.1; // Slow motion
    
    this.triggerCameraShake(0.5);
    
    // Explosion particles
    this.createParticles(this.playerGroup.position, 0x00ffcc, 40, 2);
    this.createParticles(this.playerGroup.position, 0xffffff, 20, 3);
    
    // Hide player
    this.playerGroup.visible = false;
    
    // Wait a bit in slow-mo before showing game over
    setTimeout(() => {
      this.state = 'gameover';
      this.callbacks.onGameOver(Math.floor(this.score));
    }, 1500);
  }
  
  private checkCollisions() {
    const playerBox = new THREE.Box3().setFromObject(this.playerGroup);
    playerBox.expandByScalar(-0.1); // forgiving hitbox
    
    // Obstacles
    for (let i = 0; i < this.obstacles.length; i++) {
      const obs = this.obstacles[i];
      const obsBox = new THREE.Box3().setFromObject(obs);
      
      if (playerBox.intersectsBox(obsBox)) {
        if (this.shieldActive && !obs.userData.isGap) {
          // Shield breaks obstacle
          this.triggerCameraShake(0.3);
          this.createParticles(obs.position, 0x0088ff, 15); // Shield sparks
          this.createParticles(obs.position, 0xff3366, 15); // Obstacle sparks
          this.scene.remove(obs);
          this.obstacles.splice(i, 1);
          i--;
          this.shieldActive = false;
          this.shieldBubble.visible = false;
          this.callbacks.onShieldStatus(false);
          (this.playerBody.material as THREE.MeshStandardMaterial).color.setHex(0x00ffcc);
          (this.playerBody.material as THREE.MeshStandardMaterial).emissive.setHex(0x00ffcc);
        } else {
          // Game Over Crash
          this.triggerCrash();
          return;
        }
      }
    }
    
    // Bonuses
    for (let i = 0; i < this.bonuses.length; i++) {
      const bonus = this.bonuses[i];
      const bonusBox = new THREE.Box3().setFromObject(bonus);
      
      if (playerBox.intersectsBox(bonusBox)) {
        this.triggerCameraShake(0.15);
        if (bonus.userData.type === 'shield') {
          this.createParticles(bonus.position, 0x0088ff, 20);
          this.shieldActive = true;
          this.shieldTimer = 300; // 5 seconds at 60fps
          this.shieldBubble.visible = true;
          this.callbacks.onShieldStatus(true);
          (this.playerBody.material as THREE.MeshStandardMaterial).color.setHex(0x0088ff);
          (this.playerBody.material as THREE.MeshStandardMaterial).emissive.setHex(0x0088ff);
        } else if (bonus.userData.type === 'wifi') {
          this.createParticles(bonus.position, 0xffff00, 20);
          this.multiplierActive = true;
          this.currentMultiplier = 2;
          this.multiplierTimer = 300;
          this.callbacks.onMultiplierStatus(true);
        }
        
        this.scene.remove(bonus);
        this.bonuses.splice(i, 1);
        i--;
      }
    }
  }
  
  private animate = () => {
    this.animationId = requestAnimationFrame(this.animate);
    this.elapsedTime += 0.016 * this.timeScale;
    
    if (this.starfield.material instanceof THREE.ShaderMaterial) {
      this.starfield.material.uniforms.time.value = this.elapsedTime;
    }
    
    this.updateCamera();
    
    if (this.state === 'playing' || this.state === 'crashing') {
      if (this.state === 'playing') {
        this.updatePlayer();
        this.spawnTrailParticles();
      }
      this.updateParticles();
      
      const currentSpeed = this.speed * this.timeScale;
      
      this.lastObstacleZ += currentSpeed;
      this.lastBonusZ += currentSpeed;
      
      // Move world
      this.gridHelper.position.z += currentSpeed;
      if (this.gridHelper.position.z > 10) {
        this.gridHelper.position.z -= 10;
      }
      
      this.starfield.position.z += currentSpeed * 0.1;
      if (this.starfield.position.z > 100) {
          this.starfield.position.z -= 100;
      }
      
      this.obstacles.forEach(obs => {
        obs.position.z += currentSpeed;
        if (obs.userData.isMoving) {
          obs.position.x += obs.userData.moveSpeed * this.timeScale;
          if (obs.position.x > this.laneWidth) {
            obs.position.x = this.laneWidth;
            obs.userData.moveSpeed *= -1;
          } else if (obs.position.x < -this.laneWidth) {
            obs.position.x = -this.laneWidth;
            obs.userData.moveSpeed *= -1;
          }
        }
        if (obs.userData.isSpinning) {
          obs.rotation.y += 0.1 * this.timeScale;
        }
        
        // Subtle animation when player is near
        const distZ = obs.position.z - this.playerGroup.position.z;
        if (distZ > -20 && distZ < 0) {
          const scale = 1 + Math.sin(this.elapsedTime * 15) * 0.05;
          obs.scale.set(scale, scale, scale);
        } else {
          obs.scale.set(1, 1, 1);
        }
      });
      
      this.bonuses.forEach(b => {
        b.position.z += currentSpeed;
        b.rotation.x += 0.05 * this.timeScale;
        b.rotation.y += 0.05 * this.timeScale;
      });
      
      // Cleanup & Spawn
      if (this.obstacles.length > 0 && this.obstacles[0].position.z > 10) {
        this.scene.remove(this.obstacles[0]);
        this.obstacles.shift();
      }
      
      if (this.bonuses.length > 0 && this.bonuses[0].position.z > 10) {
        this.scene.remove(this.bonuses[0]);
        this.bonuses.shift();
      }
      
      if (this.state === 'playing') {
        if (this.playerGroup.position.z - this.lastObstacleZ < 50) {
          this.spawnObstacle();
          // Occasionally spawn a second obstacle for higher density
          if (Math.random() > 0.7) {
            this.spawnObstacle();
          }
        }
        
        if (this.playerGroup.position.z - this.lastBonusZ < 60) {
          this.spawnBonus();
        }
        
        // Score & Speed
        const scoreInc = this.currentMultiplier * 0.1;
        this.score += scoreInc;
        this.speed += 0.0001;
        
        this.callbacks.onScoreUpdate(Math.floor(this.score), this.currentMultiplier);
        
        this.checkCollisions();
      }
    }
    
    this.renderer.render(this.scene, this.camera);
  }
  
  public destroy() {
    if (this.animationId !== null) {
      cancelAnimationFrame(this.animationId);
    }
    window.removeEventListener('resize', this.onWindowResize);
    window.removeEventListener('keydown', this.onKeyDown);
    
    this.particles.forEach(p => {
      if (p.mesh.material instanceof THREE.Material) p.mesh.material.dispose();
      this.scene.remove(p.mesh);
    });
    this.particleGeo.dispose();
    this.trailGeo.dispose();
    
    this.renderer.dispose();
    if (this.container.contains(this.renderer.domElement)) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
