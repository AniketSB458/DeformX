import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Eye, Grid, RotateCcw, Box } from "lucide-react";
import { SampleFEAResponse } from "../services/api";

export interface Plate3DProps {
  plateWidth: number;
  plateHeight: number;
  thickness: number;
  holeDiameter: number;
  holeCenterX: number;
  holeCenterY: number;
  material: "steel" | "aluminium";
  tensileLoadN: number;
  feaResult?: SampleFEAResponse | null;
  deformationScale?: number;
}

function stressToColor(t: number): THREE.Color {
  const clamped = Math.max(0, Math.min(1, t));
  const c = new THREE.Color();
  if (clamped < 0.25) {
    c.setRGB(0, clamped * 4, 1);
  } else if (clamped < 0.5) {
    c.setRGB(0, 1, 1 - (clamped - 0.25) * 4);
  } else if (clamped < 0.75) {
    c.setRGB((clamped - 0.5) * 4, 1, 0);
  } else {
    c.setRGB(1, 1 - (clamped - 0.75) * 4, 0);
  }
  return c;
}

export const Plate3DViewer: React.FC<Plate3DProps> = ({
  plateWidth,
  plateHeight,
  thickness,
  holeDiameter,
  holeCenterX,
  holeCenterY,
  material,
  tensileLoadN,
  feaResult = null,
  deformationScale = 100,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  const [showWireframe, setShowWireframe] = useState(true);
  const [showLoadsAndBC, setShowLoadsAndBC] = useState(true);
  const [viewMode, setViewMode] = useState<"iso" | "front">("iso");
  const [webglError, setWebglError] = useState<string | null>(null);

  const setCameraPreset = (preset: "iso" | "front") => {
    setViewMode(preset);
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const maxDim = Math.max(plateWidth, plateHeight, 100);
    if (preset === "iso") {
      cam.position.set(maxDim * 0.85, -maxDim * 0.75, maxDim * 1.05);
    } else {
      cam.position.set(0, 0, maxDim * 1.45);
    }
    ctrl.target.set(0, 0, 0);
    ctrl.update();
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 440;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#060B18");

    const maxDim = Math.max(plateWidth, plateHeight, 100);
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, maxDim * 20);
    if (viewMode === "iso") {
      camera.position.set(maxDim * 0.85, -maxDim * 0.75, maxDim * 1.05);
    } else {
      camera.position.set(0, 0, maxDim * 1.45);
    }
    cameraRef.current = camera;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
      setWebglError(null);
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : "WebGL context unavailable.");
      return;
    }

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controlsRef.current = controls;

    // Studio 3-point + hemisphere lighting for crisp metallic bevels
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.85));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(maxDim * 1.2, maxDim * 0.9, maxDim * 1.6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x00e5ff, 0.85);
    rimLight.position.set(-maxDim * 1.3, -maxDim * 0.8, maxDim * 0.7);
    scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0x8b5cf6, 0.35);
    fillLight.position.set(0, maxDim * 1.4, -maxDim);
    scene.add(fillLight);

    const grid = new THREE.GridHelper(maxDim * 2.2, 24, 0x1e293b, 0x0b1224);
    grid.rotation.x = Math.PI / 2;
    grid.position.z = -thickness / 2 - 1.5;
    scene.add(grid);

    const halfW = plateWidth / 2;
    const halfH = plateHeight / 2;
    const disposables: Array<{ dispose: () => void }> = [];

    if (feaResult && feaResult.triangles.length > 0) {
      const minStress = Math.min(...feaResult.nodal_von_mises_mpa);
      const maxStress = Math.max(...feaResult.nodal_von_mises_mpa, minStress + 1e-6);

      const positions: number[] = [];
      const colors: number[] = [];
      const zTop = thickness / 2;
      const zBot = -thickness / 2;

      const getNodePos = (idx: number): [number, number] => {
        const [x, y] = feaResult.nodes_xy[idx];
        const ux = feaResult.nodal_ux_mm[idx] * deformationScale;
        const uy = feaResult.nodal_uy_mm[idx] * deformationScale;
        return [x - halfW + ux, y - halfH + uy];
      };

      const getNodeColor = (idx: number) => {
        const norm = (feaResult.nodal_von_mises_mpa[idx] - minStress) / (maxStress - minStress);
        return stressToColor(norm);
      };

      // Track directed edges to find boundary edges (count === 1) for solid side walls
      const edgeCount = new Map<string, [number, number, number]>();
      const addEdge = (a: number, b: number) => {
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        const existing = edgeCount.get(key);
        if (existing) {
          existing[2] += 1;
        } else {
          edgeCount.set(key, [a, b, 1]);
        }
      };

      for (const [i, j, k] of feaResult.triangles) {
        const [xi, yi] = getNodePos(i);
        const [xj, yj] = getNodePos(j);
        const [xk, yk] = getNodePos(k);
        const ci = getNodeColor(i);
        const cj = getNodeColor(j);
        const ck = getNodeColor(k);

        // Top face
        positions.push(xi, yi, zTop, xj, yj, zTop, xk, yk, zTop);
        colors.push(ci.r, ci.g, ci.b, cj.r, cj.g, cj.b, ck.r, ck.g, ck.b);

        // Bottom face
        positions.push(xi, yi, zBot, xk, yk, zBot, xj, yj, zBot);
        colors.push(ci.r, ci.g, ci.b, ck.r, ck.g, ck.b, cj.r, cj.g, cj.b);

        addEdge(i, j);
        addEdge(j, k);
        addEdge(k, i);
      }

      // Stitch solid side walls along outer perimeter and circular hole wall
      for (const [a, b, count] of edgeCount.values()) {
        if (count === 1) {
          const [xa, ya] = getNodePos(a);
          const [xb, yb] = getNodePos(b);
          const ca = getNodeColor(a);
          const cb = getNodeColor(b);

          positions.push(xa, ya, zTop, xb, yb, zTop, xb, yb, zBot);
          colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cb.r, cb.g, cb.b);

          positions.push(xa, ya, zTop, xb, yb, zBot, xa, ya, zBot);
          colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, ca.r, ca.g, ca.b);
        }
      }

      const feaGeo = new THREE.BufferGeometry();
      feaGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      feaGeo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
      feaGeo.computeVertexNormals();

      const feaMat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.4,
        metalness: 0.1,
        side: THREE.DoubleSide,
      });
      scene.add(new THREE.Mesh(feaGeo, feaMat));
      disposables.push(feaGeo, feaMat);

      if (showWireframe) {
        const wireGeo = new THREE.WireframeGeometry(feaGeo);
        const wireMat = new THREE.LineBasicMaterial({
          color: 0x050914,
          transparent: true,
          opacity: 0.28,
        });
        scene.add(new THREE.LineSegments(wireGeo, wireMat));
        disposables.push(wireGeo, wireMat);
      }
    } else {
      // High-precision machined CAD plate with micro-bevel and crisp edge highlights
      const shape = new THREE.Shape();
      shape.moveTo(-halfW, -halfH);
      shape.lineTo(halfW, -halfH);
      shape.lineTo(halfW, halfH);
      shape.lineTo(-halfW, halfH);
      shape.closePath();

      const holeRadius = Math.max(0.5, holeDiameter / 2);
      const holePath = new THREE.Path();
      holePath.absarc(holeCenterX - halfW, holeCenterY - halfH, holeRadius, 0, Math.PI * 2, true);
      shape.holes.push(holePath);

      const bevelSize = Math.min(0.35, thickness * 0.08);
      const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(0.2, thickness - bevelSize * 2),
        bevelEnabled: true,
        bevelThickness: bevelSize,
        bevelSize: bevelSize,
        bevelSegments: 2,
        curveSegments: 72,
      });
      extrudeGeo.center();

      const plateMat = new THREE.MeshPhysicalMaterial({
        color: material === "steel" ? 0x64748b : 0xb8c4d4,
        metalness: material === "steel" ? 0.78 : 0.65,
        roughness: material === "steel" ? 0.28 : 0.24,
        clearcoat: 0.35,
        clearcoatRoughness: 0.25,
      });
      scene.add(new THREE.Mesh(extrudeGeo, plateMat));
      disposables.push(extrudeGeo, plateMat);

      // Crisp CAD silhouette edges
      const edgesGeo = new THREE.EdgesGeometry(extrudeGeo, 25);
      const edgesMat = new THREE.LineBasicMaterial({
        color: 0x00e5ff,
        transparent: true,
        opacity: 0.55,
      });
      scene.add(new THREE.LineSegments(edgesGeo, edgesMat));
      disposables.push(edgesGeo, edgesMat);

      if (showWireframe) {
        const wireGeo = new THREE.WireframeGeometry(extrudeGeo);
        const wireMat = new THREE.LineBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.14,
        });
        scene.add(new THREE.LineSegments(wireGeo, wireMat));
        disposables.push(wireGeo, wireMat);
      }
    }

    if (showLoadsAndBC && tensileLoadN > 0) {
      const arrowCount = 5;
      const arrowLen = Math.max(12, plateWidth * 0.18);
      for (let i = 0; i < arrowCount; i++) {
        const yPos = -halfH * 0.75 + (i / (arrowCount - 1)) * (plateHeight * 0.75);
        const arrow = new THREE.ArrowHelper(
          new THREE.Vector3(1, 0, 0),
          new THREE.Vector3(halfW + 2, yPos, 0),
          arrowLen,
          0x00e5ff,
          arrowLen * 0.28,
          arrowLen * 0.16
        );
        scene.add(arrow);

        // Triangular fixed-support cone pointing into left edge
        const coneGeo = new THREE.ConeGeometry(Math.max(1.8, plateHeight * 0.028), 4.5, 4);
        coneGeo.rotateZ(-Math.PI / 2);
        const coneMat = new THREE.MeshStandardMaterial({
          color: 0xf59e0b,
          emissive: 0x78350f,
          roughness: 0.35,
        });
        const coneMesh = new THREE.Mesh(coneGeo, coneMat);
        coneMesh.position.set(-halfW - 2.4, yPos, 0);
        scene.add(coneMesh);
        disposables.push(coneGeo, coneMat);
      }
    }

    let frameId = 0;
    const animate = () => {
      frameId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 440;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", handleResize);
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    return () => {
      cancelAnimationFrame(frameId);
      window.removeEventListener("resize", handleResize);
      resizeObserver.disconnect();
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, [
    plateWidth,
    plateHeight,
    thickness,
    holeDiameter,
    holeCenterX,
    holeCenterY,
    material,
    tensileLoadN,
    showWireframe,
    showLoadsAndBC,
    viewMode,
    feaResult,
    deformationScale,
  ]);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-[#060B18] shadow-2xl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0A1022]/90 px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs font-mono text-slate-300">
          <Box className="h-4 w-4 text-[#00E5FF]" />
          <span>
            {feaResult
              ? "3D Solid FEA von Mises Stress & Deformed Mesh"
              : "3D Parametric CAD Plate Preview (Drag to Orbit · Scroll to Zoom)"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowWireframe((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
              showWireframe
                ? "bg-cyan-500/20 text-[#00E5FF] border border-cyan-500/30"
                : "bg-slate-800 text-slate-300"
            }`}
          >
            <Grid className="h-3.5 w-3.5" /> Mesh
          </button>

          <button
            type="button"
            onClick={() => setShowLoadsAndBC((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium ${
              showLoadsAndBC
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                : "bg-slate-800 text-slate-300"
            }`}
          >
            <Eye className="h-3.5 w-3.5" /> BCs &amp; Load
          </button>

          <button
            type="button"
            onClick={() => setCameraPreset(viewMode === "iso" ? "front" : "iso")}
            className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            {viewMode === "iso" ? "2D Front" : "3D Iso"}
          </button>

          <button
            type="button"
            onClick={() => setCameraPreset("iso")}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset View
          </button>
        </div>
      </div>

      {webglError ? (
        <div className="flex h-[440px] flex-col items-center justify-center p-6 text-center text-sm text-amber-300">
          <p className="font-semibold">WebGL 3D Renderer Unavailable</p>
          <p className="mt-1 text-xs text-slate-400">{webglError}</p>
        </div>
      ) : (
        <div ref={mountRef} className="h-[440px] w-full cursor-grab active:cursor-grabbing" />
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800/80 bg-[#0A1022]/90 px-4 py-2 text-[11px] text-slate-400">
        {feaResult ? (
          <div className="flex items-center gap-3">
            <span>Stress Scale:</span>
            <span className="h-2.5 w-28 rounded-full bg-gradient-to-r from-blue-600 via-emerald-400 to-red-500" />
            <span className="font-mono text-white">
              Peak {feaResult.peak_von_mises_mpa.toFixed(2)} MPa
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> Fixed Left Edge
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-[#00E5FF]" /> Tensile Load (
              {tensileLoadN.toLocaleString()} N)
            </span>
          </div>
        )}
        <span className="font-mono text-slate-300">
          {plateWidth} × {plateHeight} × {thickness} mm · Hole Ø {holeDiameter} mm
        </span>
      </div>
    </div>
  );
};
