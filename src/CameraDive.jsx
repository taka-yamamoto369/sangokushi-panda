import { useEffect, useRef, useState } from "react";
import * as THREE from "three";

/* イージング */
const easeInOutCubic = t => t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t+2, 3)/2;
const easeInCubic    = t => t*t*t;
const easeOutQuart   = t => 1 - Math.pow(1-t, 4);

/* カメラ経路 */
const POS_SPACE  = new THREE.Vector3(0, 8000, 0);
const POS_HIGH   = new THREE.Vector3(120, 2500, 80);
const POS_MID    = new THREE.Vector3(60, 800, 40);
const POS_GROUND = new THREE.Vector3(0, 180, 0);

export default function CameraDive({ onLanded }) {
  const mountRef  = useRef(null);
  const onLandRef = useRef(onLanded);
  const [fadeOpacity, setFadeOpacity] = useState(1);  // 最初は黒
  const [showLabel, setShowLabel] = useState(false);

  useEffect(() => { onLandRef.current = onLanded; }, [onLanded]);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    /* ── レンダラー ── */
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(el.clientWidth, el.clientHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setClearColor(0x000005);
    el.appendChild(renderer.domElement);

    const camera = new THREE.PerspectiveCamera(60, el.clientWidth / el.clientHeight, 0.1, 50000);
    camera.position.copy(POS_SPACE);
    camera.lookAt(0, 0, 0);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x0a0a14, 0.0008);

    /* ── 星フィールド ── */
    const starCount = 6000;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount * 3; i++) starPos[i] = (Math.random() - 0.5) * 30000;
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xffeedd, size: 4, sizeAttenuation: true, transparent: true });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    /* ── 地球 ── */
    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(1200, 48, 48),
      new THREE.MeshPhongMaterial({ color: 0x1a3a5c, emissive: 0x0a1a2c, specular: 0x4488aa, shininess: 40, transparent: true })
    );
    earth.position.set(0, -1200, 0);
    scene.add(earth);

    /* ── 地形（山）── */
    const makeMtn = (x, z, h, r, color) => {
      const m = new THREE.Mesh(
        new THREE.ConeGeometry(r, h, 7 + Math.floor(Math.random() * 4)),
        new THREE.MeshPhongMaterial({ color, flatShading: true })
      );
      m.position.set(x, h / 2, z);
      m.rotation.y = Math.random() * Math.PI;
      return m;
    };
    [
      ...Array.from({ length: 12 }, (_, i) => makeMtn(-80 + i * 15, -20 + Math.sin(i) * 10, 60 + Math.random() * 80, 25 + Math.random() * 20, 0x4a6a3a)),
      ...Array.from({ length: 10 }, (_, i) => makeMtn(-60 + i * 18, 40 + Math.sin(i) * 8,  70 + Math.random() * 90, 28 + Math.random() * 22, 0x3a5a2a)),
      ...Array.from({ length:  6 }, (_, i) => makeMtn(100 + i * 12, -80 + Math.sin(i) * 6, 50 + Math.random() * 60, 20 + Math.random() * 15, 0x5a7a4a)),
      ...Array.from({ length:  8 }, (_, i) => makeMtn(-100+ i * 16, 80 + Math.sin(i) * 10, 55 + Math.random() * 70, 22 + Math.random() * 18, 0x3a6a3a)),
    ].forEach(m => scene.add(m));

    /* ── 大地 ── */
    const groundGeo = new THREE.PlaneGeometry(3000, 3000, 60, 60);
    const gPos = groundGeo.attributes.position;
    for (let i = 0; i < gPos.count; i++) {
      const x = gPos.getX(i), z = gPos.getZ(i);
      gPos.setY(i, Math.sin(x * 0.015) * 8 + Math.cos(z * 0.012) * 6 +
                   Math.sin(x * 0.04 + z * 0.03) * 4 + (Math.random() - 0.5) * 3);
    }
    groundGeo.computeVertexNormals();
    const ground = new THREE.Mesh(groundGeo,
      new THREE.MeshPhongMaterial({ color: 0x2a4a1a, flatShading: true, specular: 0x112208, shininess: 5 }));
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    /* ── 川 ── */
    const makeRiver = (pts, color) => {
      const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 2.5, 6, false);
      return new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ color, transparent: true, opacity: 0.75, shininess: 80, specular: 0xaaddff }));
    };
    scene.add(makeRiver([new THREE.Vector3(-300,2,-50),new THREE.Vector3(-150,1,10),new THREE.Vector3(0,1,30),new THREE.Vector3(150,1,20),new THREE.Vector3(280,2,-10)], 0x3a7aaa));
    scene.add(makeRiver([new THREE.Vector3(-280,2,-80),new THREE.Vector3(-100,1,-60),new THREE.Vector3(50,1,-40),new THREE.Vector3(200,2,-20),new THREE.Vector3(300,3,10)], 0xaa8833));

    /* ── 城砦 ── */
    const makeCastle = (x, z, color) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.BoxGeometry(20, 8, 20), new THREE.MeshPhongMaterial({ color: 0x8a7a5a, flatShading: true })));
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(4, 5, 18, 8), new THREE.MeshPhongMaterial({ color, flatShading: true }));
      tower.position.y = 13; g.add(tower);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(6, 8, 8), new THREE.MeshPhongMaterial({ color: 0x1a1a2a, flatShading: true }));
      roof.position.y = 26; g.add(roof);
      const light = new THREE.PointLight(color, 1.5, 80); light.position.set(0, 15, 0); g.add(light);
      g.position.set(x, 4, z);
      return g;
    };
    scene.add(makeCastle(-80, -30, 0xcc4444));
    scene.add(makeCastle(50,   80, 0x4444cc));
    scene.add(makeCastle(-120, 70, 0x44cc44));

    /* ── ライト ── */
    scene.add(new THREE.AmbientLight(0x334455, 0.6));
    const sun = new THREE.DirectionalLight(0xffeedd, 1.2);
    sun.position.set(300, 500, 200); scene.add(sun);
    const moon = new THREE.DirectionalLight(0x334488, 0.3);
    moon.position.set(-200, 300, -100); scene.add(moon);

    /* ── アニメーション状態（performance.now()ベース：RAF throttle耐性） ── */
    const T0       = performance.now();
    const T_SPACE  = 2500;   // 宇宙フェーズ ms
    const T_DIVE   = 3500;   // 急降下 ms
    const T_TOTAL  = T_SPACE + T_DIVE;
    let landed = false;

    /* フェードイン開始 */
    setTimeout(() => setFadeOpacity(0), 100);

    /* 着地タイマー（performance.now()で正確に発火） */
    const landTimer = setTimeout(() => {
      if (landed) return;
      landed = true;
      camera.position.copy(POS_GROUND);
      setShowLabel(true);
      setFadeOpacity(1);
      setTimeout(() => onLandRef.current?.(), 600);
    }, T_TOTAL + 200);

    let raf;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const elapsed = performance.now() - T0;
      const gameTime = elapsed / 1000;

      if (elapsed < T_SPACE) {
        /* 宇宙フェーズ：地球をゆっくり眺める */
        camera.position.copy(POS_SPACE);
        camera.lookAt(earth.position);
        earth.rotation.y += 0.001;
        stars.rotation.y += 0.0001;

      } else if (elapsed < T_TOTAL) {
        /* 急降下フェーズ */
        const t = Math.min((elapsed - T_SPACE) / T_DIVE, 1);
        const pos = new THREE.Vector3();

        if (t < 0.45) {
          pos.lerpVectors(POS_SPACE, POS_HIGH, easeOutQuart(t / 0.45));
        } else if (t < 0.8) {
          pos.lerpVectors(POS_HIGH, POS_MID, easeInOutCubic((t - 0.45) / 0.35));
        } else {
          pos.lerpVectors(POS_MID, POS_GROUND, easeInOutCubic((t - 0.8) / 0.2));
        }

        camera.position.copy(pos);
        camera.fov = 60 - easeInCubic(t) * 15;
        camera.updateProjectionMatrix();
        camera.lookAt(0, 0, 0);

        starMat.opacity = Math.max(0, 1 - t * 3);
        earth.material.opacity = Math.max(0, 1 - t * 2.5);

      } else {
        /* 着地後：旋回しながら待機 */
        camera.position.x = Math.sin(gameTime * 0.12) * 220;
        camera.position.z = Math.cos(gameTime * 0.12) * 220;
        camera.position.y = 160 + Math.sin(gameTime * 0.2) * 20;
        camera.lookAt(0, 20, 0);
      }

      renderer.render(scene, camera);
    };
    animate();

    /* リサイズ */
    const onResize = () => {
      camera.aspect = el.clientWidth / el.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(el.clientWidth, el.clientHeight);
    };
    window.addEventListener('resize', onResize);

    return () => {
      clearTimeout(landTimer);
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      if (el.contains(renderer.domElement)) el.removeChild(renderer.domElement);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000' }}>
      {/* Three.js マウント先 */}
      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />

      {/* フェードオーバーレイ */}
      <div style={{
        position: 'fixed', inset: 0, background: '#000',
        opacity: fadeOpacity,
        transition: fadeOpacity === 0 ? 'opacity 1.5s ease' : 'opacity 0.5s ease',
        pointerEvents: 'none', zIndex: 20,
      }} />

      {/* 着地後ラベル */}
      {showLabel && (
        <div style={{
          position: 'fixed', bottom: '2rem', left: '50%',
          transform: 'translateX(-50%)',
          color: 'rgba(212,160,23,0.7)',
          fontSize: '0.75rem', letterSpacing: '0.3em',
          fontFamily: '"Noto Serif SC","Noto Serif JP",serif',
          zIndex: 10, pointerEvents: 'none',
        }}>
          三国志の世界へようこそ
        </div>
      )}
    </div>
  );
}
