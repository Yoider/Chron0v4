"use client";

import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { SchemaRelationMetadata, SchemaTableMetadata } from "@/types";
import type { TablePosition3D } from "./schemaMetadata";

interface Schema3DCanvasProps {
  tables: SchemaTableMetadata[];
  relations: SchemaRelationMetadata[];
  positions: Record<string, TablePosition3D>;
  selectedTableName: string | null;
  autoRotate: boolean;
  cameraPreset: "orbit" | "iso";
  resetSignal: number;
  onSelectTable: (tableName: string | null) => void;
}

interface PulseRunner {
  curve: THREE.Curve<THREE.Vector3>;
  mesh: THREE.Mesh;
  speed: number;
  offset: number;
}

interface TableVisualEntry {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  cardMaterial: THREE.MeshStandardMaterial;
  frameMaterial: THREE.LineBasicMaterial;
  baseY: number;
  phase: number;
  colorHex: string;
}

interface RelationVisualEntry {
  fromTable: string;
  toTable: string;
  tubeMaterial: THREE.MeshBasicMaterial;
}

function createRetroTableTexture(
  table: SchemaTableMetadata,
  isSelected: boolean
): THREE.CanvasTexture {
  const width = 512;
  const height = 640;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  // Retro dark pixel cartridge background
  ctx.fillStyle = "#100f1c";
  ctx.fillRect(0, 0, width, height);

  // Subtle 16px internal pixel grid
  ctx.strokeStyle = "rgba(255,255,255,0.035)";
  ctx.lineWidth = 1;
  for (let gx = 0; gx <= width; gx += 16) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, height);
    ctx.stroke();
  }
  for (let gy = 0; gy <= height; gy += 16) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }

  // Pixel border
  ctx.strokeStyle = isSelected ? "#ffffff" : table.color;
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, width - 6, height - 6);

  // Header band
  ctx.fillStyle = "#1a1530";
  ctx.fillRect(6, 6, width - 12, 108);
  ctx.fillStyle = table.color;
  ctx.fillRect(6, 6, width - 12, 10);

  // Table name (pixel/silkscreen feel)
  ctx.fillStyle = "#ffffff";
  ctx.font = 'bold 28px "Silkscreen", "JetBrains Mono", monospace';
  ctx.fillText(table.name.slice(0, 20), 22, 56);

  // Subtitle + row count pill
  ctx.fillStyle = "#c4b5fd";
  ctx.font = '18px "JetBrains Mono", monospace';
  ctx.fillText(table.label.slice(0, 26), 22, 92);

  const countText = `${table.rowCount} ROWS`;
  ctx.fillStyle = "#0b2922";
  ctx.fillRect(width - 146, 30, 124, 34);
  ctx.strokeStyle = "#10b981";
  ctx.lineWidth = 2;
  ctx.strokeRect(width - 146, 30, 124, 34);
  ctx.fillStyle = "#6ee7b7";
  ctx.font = 'bold 16px "Silkscreen", "JetBrains Mono", monospace';
  ctx.fillText(countText, width - 134, 53);

  // Divider
  ctx.fillStyle = "#2b2547";
  ctx.fillRect(14, 118, width - 28, 3);

  // Columns list (up to 10 visible directly on monolith)
  const visibleCols = table.columns.slice(0, 10);
  let y = 158;
  for (const col of visibleCols) {
    if (col.isPrimaryKey) {
      ctx.fillStyle = "#f59e0b";
      ctx.fillRect(20, y - 18, 42, 24);
      ctx.fillStyle = "#0c0c12";
      ctx.font = 'bold 14px "JetBrains Mono", monospace';
      ctx.fillText("PK", 30, y);
    } else if (col.isForeignKey) {
      ctx.fillStyle = "#0891b2";
      ctx.fillRect(20, y - 18, 42, 24);
      ctx.fillStyle = "#ffffff";
      ctx.font = 'bold 14px "JetBrains Mono", monospace';
      ctx.fillText("FK", 30, y);
    } else if (col.isUnique) {
      ctx.fillStyle = "#7c3aed";
      ctx.fillRect(20, y - 18, 42, 24);
      ctx.fillStyle = "#ffffff";
      ctx.font = 'bold 14px "JetBrains Mono", monospace';
      ctx.fillText("UK", 30, y);
    } else {
      ctx.fillStyle = "#231e3a";
      ctx.fillRect(20, y - 18, 42, 24);
      ctx.fillStyle = "#94a3b8";
      ctx.font = '14px "JetBrains Mono", monospace';
      ctx.fillText("--", 31, y);
    }

    ctx.fillStyle = "#f1effa";
    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.fillText(col.name.slice(0, 18), 76, y);

    ctx.fillStyle = "#94a3b8";
    ctx.font = '16px "JetBrains Mono", monospace';
    ctx.textAlign = "right";
    ctx.fillText(col.type.slice(0, 14), width - 22, y);
    ctx.textAlign = "left";

    // Row separator
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fillRect(20, y + 12, width - 40, 1);
    y += 42;
  }

  if (table.columns.length > 10) {
    ctx.fillStyle = "#a78bfa";
    ctx.font = '16px "JetBrains Mono", monospace';
    ctx.fillText(`+ ${table.columns.length - 10} campos más (clic para ver)`, 22, height - 24);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

function checkWebGLSupport(): boolean {
  try {
    const testCanvas = document.createElement("canvas");
    return Boolean(
      window.WebGLRenderingContext &&
        (testCanvas.getContext("webgl2") ||
          testCanvas.getContext("webgl") ||
          testCanvas.getContext("experimental-webgl"))
    );
  } catch {
    return false;
  }
}

export const Schema3DCanvas: React.FC<Schema3DCanvasProps> = ({
  tables,
  relations,
  positions,
  selectedTableName,
  autoRotate,
  cameraPreset,
  resetSignal,
  onSelectTable,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglUnavailable, setWebglUnavailable] = useState(
    () => typeof window !== "undefined" && !checkWebGLSupport()
  );

  const selectedRef = useRef<string | null>(selectedTableName);
  const hoveredRef = useRef<string | null>(null);
  const autoRotateRef = useRef<boolean>(autoRotate);
  const flyTargetRef = useRef<{
    cameraPos: THREE.Vector3;
    lookAt: THREE.Vector3;
    active: boolean;
  }>({
    cameraPos: new THREE.Vector3(0, 9.5, 16.5),
    lookAt: new THREE.Vector3(0, 1.5, 0),
    active: false,
  });

  useEffect(() => {
    selectedRef.current = selectedTableName;
  }, [selectedTableName]);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  // Smooth fly-to whenever cameraPreset or resetSignal changes
  useEffect(() => {
    if (cameraPreset === "iso") {
      flyTargetRef.current = {
        cameraPos: new THREE.Vector3(14, 13.5, 14),
        lookAt: new THREE.Vector3(0, 1.2, 0),
        active: true,
      };
    } else {
      flyTargetRef.current = {
        cameraPos: new THREE.Vector3(0, 9.5, 16.5),
        lookAt: new THREE.Vector3(0, 1.4, 0),
        active: true,
      };
    }
  }, [cameraPreset, resetSignal]);

  // Fly to table whenever selectedTableName updates externally (e.g. clicking relation in Inspector)
  useEffect(() => {
    if (!selectedTableName) return;
    const pos = positions[selectedTableName];
    if (!pos) return;
    flyTargetRef.current = {
      cameraPos: new THREE.Vector3(pos.x, pos.y + 2.4, pos.z + 7.2),
      lookAt: new THREE.Vector3(pos.x, pos.y, pos.z),
      active: true,
    };
  }, [selectedTableName, positions]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (webglUnavailable) {
      return;
    }

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 320);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      void Promise.resolve().then(() => setWebglUnavailable(true));
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 140);
    camera.position.copy(flyTargetRef.current.cameraPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.maxDistance = 38;
    controls.minDistance = 4.2;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.target.copy(flyTargetRef.current.lookAt);

    // Stop camera fly-to if user grabs orbit controls manually
    const handleStartOrbit = () => {
      flyTargetRef.current.active = false;
    };
    controls.addEventListener("start", handleStartOrbit);

    // Ambient + retro purple/cyan lights
    const ambientLight = new THREE.AmbientLight(0xd8ccf8, 1.35);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
    dirLight.position.set(10, 18, 14);
    scene.add(dirLight);

    const purpleGlow = new THREE.PointLight(0x8b5cf6, 18, 45);
    purpleGlow.position.set(-6, 8, -4);
    scene.add(purpleGlow);

    const cyanGlow = new THREE.PointLight(0x22d3ee, 14, 45);
    cyanGlow.position.set(8, 7, 8);
    scene.add(cyanGlow);

    // Retro 32/64-bit glowing floor grid
    const gridFloor = new THREE.GridHelper(42, 42, 0x6d28d9, 0x221d3b);
    gridFloor.position.y = -3.4;
    const gridMaterials = Array.isArray(gridFloor.material)
      ? gridFloor.material
      : [gridFloor.material];
    for (const gm of gridMaterials) {
      gm.transparent = true;
      gm.opacity = 0.48;
    }
    scene.add(gridFloor);

    // Subtle floating pixel specks
    const speckCount = 140;
    const speckPositions = new Float32Array(speckCount * 3);
    for (let i = 0; i < speckCount; i += 1) {
      speckPositions[i * 3] = (Math.sin(i * 17.3) * 0.5) * 34;
      speckPositions[i * 3 + 1] = -2.2 + ((i * 7) % 12);
      speckPositions[i * 3 + 2] = (Math.cos(i * 23.1) * 0.5) * 34;
    }
    const speckGeo = new THREE.BufferGeometry();
    speckGeo.setAttribute("position", new THREE.BufferAttribute(speckPositions, 3));
    const speckMat = new THREE.PointsMaterial({
      color: 0x8b5cf6,
      size: 0.09,
      transparent: true,
      opacity: 0.45,
    });
    const specks = new THREE.Points(speckGeo, speckMat);
    scene.add(specks);

    // Build 3D table monoliths
    const disposables: Array<{ dispose: () => void }> = [gridGeoProxy(gridFloor), speckGeo, speckMat];
    const tableEntries = new Map<string, TableVisualEntry>();
    const interactiveMeshes: THREE.Mesh[] = [];

    const slabGeo = new THREE.BoxGeometry(3.2, 4.0, 0.28);
    const frontGeo = new THREE.PlaneGeometry(3.12, 3.92);
    const edgesGeo = new THREE.EdgesGeometry(slabGeo);
    const shadowGeo = new THREE.BoxGeometry(3.26, 0.08, 0.9);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: 0x05050a,
      transparent: true,
      opacity: 0.72,
    });
    disposables.push(slabGeo, frontGeo, edgesGeo, shadowGeo, shadowMat);

    tables.forEach((table, idx) => {
      const pos = positions[table.name] ?? {
        x: (idx - tables.length / 2) * 4.5,
        y: 1.5,
        z: 0,
      };

      const group = new THREE.Group();
      group.position.set(pos.x, pos.y, pos.z);

      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x151326,
        roughness: 0.45,
        metalness: 0.25,
      });
      const slabMesh = new THREE.Mesh(slabGeo, bodyMat);
      slabMesh.userData.tableName = table.name;
      group.add(slabMesh);
      interactiveMeshes.push(slabMesh);

      const texture = createRetroTableTexture(
        table,
        table.name === selectedRef.current
      );
      const cardMat = new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.35,
        metalness: 0.1,
        transparent: true,
        opacity: 1,
      });
      const frontMesh = new THREE.Mesh(frontGeo, cardMat);
      frontMesh.position.z = 0.15;
      frontMesh.userData.tableName = table.name;
      group.add(frontMesh);
      interactiveMeshes.push(frontMesh);

      const backMesh = new THREE.Mesh(frontGeo, cardMat);
      backMesh.position.z = -0.15;
      backMesh.rotation.y = Math.PI;
      group.add(backMesh);

      const frameMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(table.color),
        transparent: true,
        opacity: 0.92,
      });
      const wireframe = new THREE.LineSegments(edgesGeo, frameMat);
      group.add(wireframe);

      // Retro grounded pixel shadow beneath monolith
      const dropShadow = new THREE.Mesh(shadowGeo, shadowMat);
      dropShadow.position.set(0.12, -pos.y - 3.32, 0.12);
      group.add(dropShadow);

      scene.add(group);
      disposables.push(bodyMat, texture, cardMat, frameMat);

      tableEntries.set(table.name, {
        group,
        hitMesh: slabMesh,
        cardMaterial: cardMat,
        frameMaterial: frameMat,
        baseY: pos.y,
        phase: idx * 0.9,
        colorHex: table.color,
      });
    });

    // Build 3D relation tubes + animated voxel pulses
    const relationEntries: RelationVisualEntry[] = [];
    const pulses: PulseRunner[] = [];
    const pulseGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    disposables.push(pulseGeo);

    relations.forEach((rel, idx) => {
      const fromEntry = tableEntries.get(rel.fromTable);
      const toEntry = tableEntries.get(rel.toTable);
      if (!fromEntry || !toEntry) return;

      const start = fromEntry.group.position.clone();
      const end = toEntry.group.position.clone();

      let curve: THREE.Curve<THREE.Vector3>;
      if (rel.fromTable === rel.toTable) {
        // Dedicated 3D loop arc above table for self-relation (CompanyContextNode tree branch)
        const p0 = start.clone().add(new THREE.Vector3(-1.1, 2.0, 0));
        const p1 = start.clone().add(new THREE.Vector3(-1.3, 3.6, 1.1));
        const p2 = start.clone().add(new THREE.Vector3(1.3, 3.6, -1.1));
        const p3 = start.clone().add(new THREE.Vector3(1.1, 2.0, 0));
        curve = new THREE.CubicBezierCurve3(p0, p1, p2, p3);
      } else {
        const mid = start.clone().lerp(end, 0.5);
        const distance = start.distanceTo(end);
        mid.y += Math.min(2.6, distance * 0.24) + (idx % 2 === 0 ? 0.25 : -0.2);
        curve = new THREE.CatmullRomCurve3([start, mid, end]);
      }

      const tubeGeo = new THREE.TubeGeometry(curve, 36, 0.045, 6, false);
      const tubeMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(rel.color),
        transparent: true,
        opacity: 0.72,
      });
      const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
      scene.add(tubeMesh);
      disposables.push(tubeGeo, tubeMat);

      relationEntries.push({
        fromTable: rel.fromTable,
        toTable: rel.toTable,
        tubeMaterial: tubeMat,
      });

      const pulseMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(rel.color),
        transparent: true,
        opacity: 0.95,
      });
      const pulseMesh = new THREE.Mesh(pulseGeo, pulseMat);
      scene.add(pulseMesh);
      disposables.push(pulseMat);

      pulses.push({
        curve,
        mesh: pulseMesh,
        speed: 0.22 + (idx % 3) * 0.06,
        offset: (idx * 0.27) % 1,
      });
    });

    // Raycasting for hover & click selection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointer = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const handlePointerMove = (ev: PointerEvent) => {
      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      const hitName = (hits[0]?.object?.userData?.tableName as string) || null;
      hoveredRef.current = hitName;
      renderer.domElement.style.cursor = hitName ? "pointer" : "grab";
    };

    const handlePointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const handlePointerUp = (ev: PointerEvent) => {
      const dx = ev.clientX - pointerDownPos.x;
      const dy = ev.clientY - pointerDownPos.y;
      if (Math.hypot(dx, dy) > 6) return; // Was dragging/orbiting

      updatePointer(ev);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(interactiveMeshes, false);
      const hitName = (hits[0]?.object?.userData?.tableName as string) || null;
      onSelectTable(hitName);
    };

    renderer.domElement.addEventListener("pointermove", handlePointerMove);
    renderer.domElement.addEventListener("pointerdown", handlePointerDown);
    renderer.domElement.addEventListener("pointerup", handlePointerUp);

    // Resize observer
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(entry.contentRect.width, 200);
      const h = Math.max(entry.contentRect.height, 200);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(container);

    // Animation loop
    let animId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      animId = window.requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();

      controls.autoRotate =
        autoRotateRef.current && !selectedRef.current && !hoveredRef.current;
      controls.autoRotateSpeed = 0.55;

      if (flyTargetRef.current.active) {
        camera.position.lerp(flyTargetRef.current.cameraPos, 0.08);
        controls.target.lerp(flyTargetRef.current.lookAt, 0.1);
        if (
          camera.position.distanceTo(flyTargetRef.current.cameraPos) < 0.05 &&
          controls.target.distanceTo(flyTargetRef.current.lookAt) < 0.05
        ) {
          flyTargetRef.current.active = false;
        }
      }

      controls.update();

      const focusTable = hoveredRef.current || selectedRef.current;
      const connectedNames = new Set<string>();
      if (focusTable) {
        connectedNames.add(focusTable);
        for (const r of relationEntries) {
          if (r.fromTable === focusTable) connectedNames.add(r.toTable);
          if (r.toTable === focusTable) connectedNames.add(r.fromTable);
        }
      }

      // Update monolith floating + focus highlighting
      for (const [name, entry] of tableEntries.entries()) {
        const bob =
          focusTable === name ? 0.18 : Math.sin(elapsed * 1.4 + entry.phase) * 0.12;
        entry.group.position.y = entry.baseY + bob;

        const targetScale =
          selectedRef.current === name
            ? 1.07
            : hoveredRef.current === name
            ? 1.04
            : 1.0;
        entry.group.scale.lerp(
          new THREE.Vector3(targetScale, targetScale, targetScale),
          0.12
        );

        const isHighlighted = !focusTable || connectedNames.has(name);
        entry.cardMaterial.opacity = isHighlighted ? 1.0 : 0.34;
        entry.frameMaterial.opacity = isHighlighted ? 0.96 : 0.25;
      }

      // Highlight active relations
      for (const rel of relationEntries) {
        const isActive =
          !focusTable ||
          rel.fromTable === focusTable ||
          rel.toTable === focusTable;
        rel.tubeMaterial.opacity = isActive ? 0.85 : 0.14;
      }

      // Travel animated voxel data packets along curves
      for (const pulse of pulses) {
        const t = (elapsed * pulse.speed + pulse.offset) % 1;
        const point = pulse.curve.getPointAt(t);
        pulse.mesh.position.copy(point);
        pulse.mesh.rotation.x = elapsed * 2;
        pulse.mesh.rotation.y = elapsed * 2;
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      window.cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointermove", handlePointerMove);
      renderer.domElement.removeEventListener("pointerdown", handlePointerDown);
      renderer.domElement.removeEventListener("pointerup", handlePointerUp);
      controls.removeEventListener("start", handleStartOrbit);
      controls.dispose();
      renderer.dispose();
      for (const item of disposables) {
        item.dispose();
      }
      container.innerHTML = "";
    };
  }, [tables, relations, positions, onSelectTable, webglUnavailable]);

  // Graceful Retro 32/64-bit CSS 3D Perspective Fallback if WebGL unavailable
  if (webglUnavailable) {
    return (
      <div className="w-full h-full overflow-auto p-8 flex items-center justify-center">
        <div
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 max-w-5xl"
          style={{ perspective: "1200px" }}
        >
          {tables.map((t) => {
            const isSelected = t.name === selectedTableName;
            return (
              <button
                key={t.name}
                type="button"
                onClick={() => onSelectTable(t.name)}
                style={{
                  transform: isSelected
                    ? "rotateX(0deg) rotateY(0deg) scale(1.03)"
                    : "rotateX(7deg) rotateY(-6deg)",
                  borderColor: isSelected ? "#ffffff" : t.color,
                }}
                className="notion-box p-4 text-left transition-transform duration-300 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                  <span className="font-silk text-xs text-white">{t.name}</span>
                  <span className="pixel-tag text-[9px] border-emerald-500/60 text-emerald-200">
                    {t.rowCount} filas
                  </span>
                </div>
                <div className="mt-2 space-y-1">
                  {t.columns.slice(0, 6).map((c) => (
                    <div
                      key={c.name}
                      className="flex justify-between text-[11px] font-mono text-purple-200/80"
                    >
                      <span>{c.name}</span>
                      <span className="text-purple-400/70">{c.type}</span>
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="w-full h-full select-none outline-none"
      aria-label="Lienzo 3D interactivo del esquema de base de datos"
    />
  );
};

function gridGeoProxy(grid: THREE.GridHelper): { dispose: () => void } {
  return {
    dispose: () => {
      grid.geometry.dispose();
      const mats = Array.isArray(grid.material) ? grid.material : [grid.material];
      for (const m of mats) m.dispose();
    },
  };
}
