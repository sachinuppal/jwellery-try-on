"use client";

import React, { useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useGLTF, Environment } from "@react-three/drei";

// ==========================================
// Types & Interfaces
// ==========================================

interface Product {
  id: string;
  category: "rings" | "earrings" | "necklaces";
  name: string;
  price: string;
  emoji: string;
  color: string;
  scaleFactor: number;
  thickness: number;
}

interface DetectionData {
  category: "rings" | "earrings" | "necklaces";
  handLandmarks?: any[]; // 21 landmarks for hand 0
  faceLandmarks?: any[]; // 478 landmarks for face 0
  videoWidth: number;
  videoHeight: number;
}

// ==========================================
// Hardcoded Products Catalog
// ==========================================

const PRODUCTS: Product[] = [
  // Rings
  {
    id: "r1",
    category: "rings",
    name: "Classic Gold Band",
    price: "₹4,999",
    emoji: "💍",
    color: "#FFD700",
    scaleFactor: 1.0,
    thickness: 0.15,
  },
  {
    id: "r2",
    category: "rings",
    name: "Platinum Solitaire",
    price: "₹14,999",
    emoji: "💍",
    color: "#E5E4E2",
    scaleFactor: 1.1,
    thickness: 0.1,
  },
  {
    id: "r3",
    category: "rings",
    name: "Rose Gold Eternity",
    price: "₹7,999",
    emoji: "💍",
    color: "#B76E79",
    scaleFactor: 0.95,
    thickness: 0.12,
  },
  {
    id: "r4",
    category: "rings",
    name: "Royal Emerald Band",
    price: "₹19,999",
    emoji: "💍",
    color: "#097969",
    scaleFactor: 1.05,
    thickness: 0.18,
  },

  // Earrings
  {
    id: "e1",
    category: "earrings",
    name: "Classic Silver Studs",
    price: "₹2,999",
    emoji: "💎",
    color: "#C0C0C0",
    scaleFactor: 1.0,
    thickness: 0.2,
  },
  {
    id: "e2",
    category: "earrings",
    name: "Gold Drop Hoops",
    price: "₹5,999",
    emoji: "💎",
    color: "#FFD700",
    scaleFactor: 1.3,
    thickness: 0.15,
  },
  {
    id: "e3",
    category: "earrings",
    name: "Rose Gold Petals",
    price: "₹4,499",
    emoji: "💎",
    color: "#B76E79",
    scaleFactor: 1.1,
    thickness: 0.18,
  },
  {
    id: "e4",
    category: "earrings",
    name: "Emerald Clusters",
    price: "₹8,999",
    emoji: "💎",
    color: "#097969",
    scaleFactor: 1.25,
    thickness: 0.25,
  },

  // Necklaces
  {
    id: "n1",
    category: "necklaces",
    name: "Emerald Majesty",
    price: "₹1,49,999",
    emoji: "📿",
    color: "#E5E4E2", // Silver base
    scaleFactor: 1.0,
    thickness: 0.022,
  },
  {
    id: "n2",
    category: "necklaces",
    name: "Pink Teardrop Solitaire",
    price: "₹1,89,999",
    emoji: "📿",
    color: "#E5E4E2", // Silver base
    scaleFactor: 1.05,
    thickness: 0.018,
  },
  {
    id: "n3",
    category: "necklaces",
    name: "Vantara Heritage",
    price: "₹2,99,999",
    emoji: "📿",
    color: "#FFD700", // Gold base
    scaleFactor: 1.1,
    thickness: 0.03,
  },
  {
    id: "n4",
    category: "necklaces",
    name: "Rose Gold Essence",
    price: "₹24,999",
    emoji: "📿",
    color: "#B76E79",
    scaleFactor: 0.95,
    thickness: 0.02,
  },
];

// ==========================================
// 3D Coordinate Mapping Helper
// ==========================================

const get3DPosition = (
  landmark: { x: number; y: number; z: number },
  videoWidth: number,
  videoHeight: number,
  size: { width: number; height: number },
  camera: THREE.Camera
): THREE.Vector3 => {
  // 1. Coordinates alignment:
  // Using landmark.x directly reverses the horizontal mapping, matching the mirrored scaleX(-1) CSS video element.
  let nx = landmark.x;
  let ny = landmark.y;

  // 2. Compensate for CSS object-cover cropping
  const va = videoWidth / videoHeight;
  const ca = size.width / size.height;

  if (ca > va) {
    // Canvas is wider than video, so video height is cropped top/bottom
    ny = ny * (ca / va) - (ca / va - 1) / 2;
  } else {
    // Canvas is taller than video, so video width is cropped left/right
    nx = nx * (va / ca) - (va / ca - 1) / 2;
  }

  // 3. Convert normalized [0, 1] to NDC [-1, 1]
  const x_ndc = nx * 2 - 1;
  const y_ndc = -(ny * 2) + 1; // Flip Y for WebGL

  // 4. Manual Perspective Projection
  // Base depth distance from camera (camera is at z=5)
  const baseDistance = 4.5;
  const zScale = 2.0; // Scale factor for depth
  const d = baseDistance + landmark.z * zScale;

  const perspectiveCamera = camera as THREE.PerspectiveCamera;
  const fovRad = (perspectiveCamera.fov * Math.PI) / 180;
  
  // Height and width of the frustum plane at distance d
  const planeHeight = 2.0 * d * Math.tan(fovRad / 2.0);
  const planeWidth = planeHeight * (size.width / size.height);

  // Map NDC to the plane coordinates
  const worldX = x_ndc * (planeWidth / 2.0);
  const worldY = y_ndc * (planeHeight / 2.0);
  const worldZ = camera.position.z - d;

  return new THREE.Vector3(worldX, worldY, worldZ);
};

// ==========================================
// 3D Rendering Trackers
// ==========================================

// --- Ring Tracker ---
const RingTryOn = ({
  product,
  landmarksRef,
  offset,
}: {
  product: Product;
  landmarksRef: React.RefObject<DetectionData | null>;
  offset: { scale: number; zOffset: number };
}) => {
  const meshRef = useRef<THREE.Mesh>(null);
  const { camera, size } = useThree();

  // Smoothing refs
  const smoothedPosition = useRef<THREE.Vector3>(new THREE.Vector3());
  const smoothedQuaternion = useRef<THREE.Quaternion>(new THREE.Quaternion());
  const smoothedScale = useRef<THREE.Vector3>(new THREE.Vector3(1, 1, 1));
  const wasVisibleRef = useRef<boolean>(false);

  useFrame(() => {
    const data = landmarksRef.current;
    if (!meshRef.current) return;

    if (
      !data ||
      data.category !== "rings" ||
      !data.handLandmarks ||
      data.handLandmarks.length === 0
    ) {
      meshRef.current.visible = false;
      wasVisibleRef.current = false;
      return;
    }

    const lm = data.handLandmarks;
    const lm13 = lm[13]; // Ring finger proximal joint
    const lm14 = lm[14]; // Ring finger intermediate joint

    if (!lm13 || !lm14) {
      meshRef.current.visible = false;
      wasVisibleRef.current = false;
      return;
    }

    meshRef.current.visible = true;

    // Project coordinates
    const p13 = get3DPosition(
      lm13,
      data.videoWidth,
      data.videoHeight,
      size,
      camera
    );
    const p14 = get3DPosition(
      lm14,
      data.videoWidth,
      data.videoHeight,
      size,
      camera
    );

    // Target midpoint position (allow shifting along the finger using zOffset)
    const v = p14.clone().sub(p13);
    const dist = v.length();
    const vNormalized = v.clone().normalize();
    const targetPos = p13.clone().add(p14).multiplyScalar(0.5).add(vNormalized.clone().multiplyScalar(offset.zOffset * dist));

    // Orientation along finger vector
    const targetQuat = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 0, 1),
      vNormalized
    );

    // Scale proportional to segment length and user offset
    const ringRadius = dist * 0.38 * product.scaleFactor * offset.scale;
    const targetScale = new THREE.Vector3(ringRadius, ringRadius, ringRadius);

    // Apply exponential smoothing
    if (!wasVisibleRef.current) {
      smoothedPosition.current.copy(targetPos);
      smoothedQuaternion.current.copy(targetQuat);
      smoothedScale.current.copy(targetScale);
      
      meshRef.current.position.copy(targetPos);
      meshRef.current.quaternion.copy(targetQuat);
      meshRef.current.scale.copy(targetScale);
      
      wasVisibleRef.current = true;
    } else {
      smoothedPosition.current.lerp(targetPos, 0.25);
      smoothedQuaternion.current.slerp(targetQuat, 0.2);
      smoothedScale.current.lerp(targetScale, 0.2);
      
      meshRef.current.position.copy(smoothedPosition.current);
      meshRef.current.quaternion.copy(smoothedQuaternion.current);
      meshRef.current.scale.copy(smoothedScale.current);
    }
  });

  return (
    <mesh ref={meshRef}>
      <torusGeometry args={[1, product.thickness, 16, 64]} />
      <meshPhysicalMaterial
        color={product.color}
        metalness={0.95}
        roughness={0.12}
        clearcoat={1.0}
        clearcoatRoughness={0.05}
      />

      {/* Finger Occluder: Invisible cylinder to mask the back half of the ring */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.84, 0.84, 2.5, 16]} />
        <meshBasicMaterial colorWrite={false} depthWrite={true} />
      </mesh>
      
      {/* Gemstones for Premium Realism */}
      {/* 1. Platinum Solitaire Diamond Gemstone */}
      {product.id === "r2" && (
        <mesh position={[0, 1.05, 0]}>
          <octahedronGeometry args={[0.22, 0]} />
          <meshPhysicalMaterial 
            color="#ffffff" 
            roughness={0.0} 
            metalness={0.0}
            transmission={0.95}
            thickness={1.2}
            ior={2.4}
            clearcoat={1.0}
            clearcoatRoughness={0.0}
          />
        </mesh>
      )}

      {/* 2. Royal Emerald Ring Cut Gemstone */}
      {product.id === "r4" && (
        <mesh position={[0, 1.04, 0]} scale={[1, 1, 0.75]}>
          <boxGeometry args={[0.24, 0.24, 0.2]} />
          <meshPhysicalMaterial 
            color="#097969" 
            roughness={0.05} 
            metalness={0.1}
            transmission={0.7}
            thickness={0.8}
            ior={1.57}
            clearcoat={1.0}
            clearcoatRoughness={0.02}
          />
        </mesh>
      )}

      {/* 3. Rose Gold Eternity (Small diamond beads all around) */}
      {product.id === "r3" && (
        <group>
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
            const angle = (i * Math.PI) / 4;
            return (
              <mesh key={i} position={[Math.cos(angle), Math.sin(angle), 0]}>
                <sphereGeometry args={[0.08, 8, 8]} />
                <meshPhysicalMaterial 
                  color="#ffffff" 
                  roughness={0.0} 
                  metalness={0.0}
                  transmission={0.95}
                  thickness={0.5}
                  ior={2.4}
                />
              </mesh>
            );
          })}
        </group>
      )}
    </mesh>
  );
};

// --- Earrings Tracker ---
const EarringsTryOn = ({
  product,
  landmarksRef,
  offset,
}: {
  product: Product;
  landmarksRef: React.RefObject<DetectionData | null>;
  offset: { scale: number; yOffset: number };
}) => {
  const leftEarRef = useRef<THREE.Group>(null);
  const rightEarRef = useRef<THREE.Group>(null);
  const { camera, size } = useThree();

  // Smoothing refs
  const smoothedLeftPos = useRef<THREE.Vector3>(new THREE.Vector3());
  const smoothedRightPos = useRef<THREE.Vector3>(new THREE.Vector3());
  const smoothedQuat = useRef<THREE.Quaternion>(new THREE.Quaternion());
  const smoothedScale = useRef<number>(1);
  const wasVisibleRef = useRef<boolean>(false);

  useFrame(() => {
    const data = landmarksRef.current;
    if (!leftEarRef.current || !rightEarRef.current) return;

    if (
      !data ||
      data.category !== "earrings" ||
      !data.faceLandmarks ||
      data.faceLandmarks.length === 0
    ) {
      leftEarRef.current.visible = false;
      rightEarRef.current.visible = false;
      wasVisibleRef.current = false;
      return;
    }

    const lm = data.faceLandmarks;
    const lm234 = lm[234]; // Left ear tragus
    const lm454 = lm[454]; // Right ear tragus
    const lm10 = lm[10];   // Forehead top
    const lm152 = lm[152]; // Chin bottom

    if (!lm234 || !lm454 || !lm10 || !lm152) {
      leftEarRef.current.visible = false;
      rightEarRef.current.visible = false;
      wasVisibleRef.current = false;
      return;
    }

    leftEarRef.current.visible = true;
    rightEarRef.current.visible = true;

    const p234 = get3DPosition(
      lm234,
      data.videoWidth,
      data.videoHeight,
      size,
      camera
    );
    const p454 = get3DPosition(
      lm454,
      data.videoWidth,
      data.videoHeight,
      size,
      camera
    );
    const p10 = get3DPosition(
      lm10,
      data.videoWidth,
      data.videoHeight,
      size,
      camera
    );
    const p152 = get3DPosition(
      lm152,
      data.videoWidth,
      data.videoHeight,
      size,
      camera
    );

    // Calculate head rotation (quat)
    const earVec = p454.clone().sub(p234).normalize();
    const headY = p10.clone().sub(p152).normalize();
    const headZ = new THREE.Vector3().crossVectors(earVec, headY).normalize();
    const headY_ortho = new THREE.Vector3().crossVectors(headZ, earVec).normalize();
    const rotationMatrix = new THREE.Matrix4().makeBasis(earVec, headY_ortho, headZ);
    const headQuat = new THREE.Quaternion().setFromRotationMatrix(rotationMatrix);

    const faceHeight = p10.distanceTo(p152);
    const faceWidth = p234.distanceTo(p454);

    // Offset earrings downward to sit on the ear lobes (4% of face height below tragus + yOffset)
    // Rotate offset vector to align with the head's rotation!
    const offsetVector = new THREE.Vector3(0, -faceHeight * (0.04 + offset.yOffset), 0).applyQuaternion(headQuat);
    const leftLobePos = p234.clone().add(offsetVector);
    const rightLobePos = p454.clone().add(offsetVector);

    const targetScale = faceWidth * 0.045 * product.scaleFactor * offset.scale;

    // Apply exponential smoothing
    if (!wasVisibleRef.current) {
      smoothedLeftPos.current.copy(leftLobePos);
      smoothedRightPos.current.copy(rightLobePos);
      smoothedQuat.current.copy(headQuat);
      smoothedScale.current = targetScale;
      
      leftEarRef.current.position.copy(leftLobePos);
      rightEarRef.current.position.copy(rightLobePos);
      leftEarRef.current.quaternion.copy(headQuat);
      rightEarRef.current.quaternion.copy(headQuat);
      leftEarRef.current.scale.setScalar(targetScale);
      rightEarRef.current.scale.setScalar(targetScale);
      
      wasVisibleRef.current = true;
    } else {
      smoothedLeftPos.current.lerp(leftLobePos, 0.25);
      smoothedRightPos.current.lerp(rightLobePos, 0.25);
      smoothedQuat.current.slerp(headQuat, 0.2);
      smoothedScale.current = THREE.MathUtils.lerp(smoothedScale.current, targetScale, 0.2);
      
      leftEarRef.current.position.copy(smoothedLeftPos.current);
      rightEarRef.current.position.copy(smoothedRightPos.current);
      leftEarRef.current.quaternion.copy(smoothedQuat.current);
      rightEarRef.current.quaternion.copy(smoothedQuat.current);
      leftEarRef.current.scale.setScalar(smoothedScale.current);
      rightEarRef.current.scale.setScalar(smoothedScale.current);
    }
  });

  const renderEarringGeometry = () => {
    // 1. Gold Drop Hoops (Torus rotated vertically)
    if (product.id === "e2") {
      return (
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[1, 0.18, 16, 48]} />
          <meshPhysicalMaterial 
            color={product.color} 
            metalness={0.95} 
            roughness={0.12} 
            clearcoat={1.0}
            clearcoatRoughness={0.05}
          />
        </mesh>
      );
    }

    // 2. Rose Gold Petals (Flower shape: central sphere + 5 surrounding spheres)
    if (product.id === "e3") {
      return (
        <group>
          {/* Center */}
          <mesh>
            <sphereGeometry args={[0.5, 16, 16]} />
            <meshPhysicalMaterial 
              color="#ffffff" 
              roughness={0.0} 
              transmission={0.95}
              thickness={0.5}
              ior={2.4}
            />
          </mesh>
          {/* Petals */}
          {[0, 1, 2, 3, 4].map((i) => {
            const angle = (i * 2 * Math.PI) / 5;
            return (
              <mesh key={i} position={[Math.cos(angle) * 0.6, Math.sin(angle) * 0.6, 0]}>
                <sphereGeometry args={[0.3, 16, 16]} />
                <meshPhysicalMaterial 
                  color={product.color} 
                  metalness={0.95} 
                  roughness={0.15} 
                  clearcoat={1.0}
                />
              </mesh>
            );
          })}
        </group>
      );
    }

    // 3. Emerald Clusters (Emerald bead + diamond halo)
    if (product.id === "e4") {
      return (
        <group>
          {/* Center Emerald */}
          <mesh scale={[1, 1, 0.6]}>
            <sphereGeometry args={[0.6, 16, 16]} />
            <meshPhysicalMaterial 
              color="#097969" 
              roughness={0.05} 
              transmission={0.7}
              thickness={0.8}
              ior={1.57}
              clearcoat={1.0}
            />
          </mesh>
          {/* Silver Halo Beads */}
          {[0, 1, 2, 3, 4, 5].map((i) => {
            const angle = (i * Math.PI) / 3;
            return (
              <mesh key={i} position={[Math.cos(angle) * 0.8, Math.sin(angle) * 0.8, 0]}>
                <sphereGeometry args={[0.18, 8, 8]} />
                <meshPhysicalMaterial 
                  color="#C0C0C0" 
                  metalness={0.95} 
                  roughness={0.15} 
                  clearcoat={1.0}
                />
              </mesh>
            );
          })}
        </group>
      );
    }

    // 4. Default Studs (Sphere)
    return (
      <mesh>
        <sphereGeometry args={[1, 32, 32]} />
        <meshPhysicalMaterial 
          color={product.color} 
          metalness={0.95} 
          roughness={0.12} 
          clearcoat={1.0}
        />
      </mesh>
    );
  };

  return (
    <>
      <group ref={leftEarRef}>{renderEarringGeometry()}</group>
      <group ref={rightEarRef}>{renderEarringGeometry()}</group>
    </>
  );
};

// --- Pink Teardrop Pendant GLB Loader ---
const PinkTeardropPendant = () => {
  const { scene } = useGLTF("/models/pink_teardrop.glb");
  
  const clonedScene = React.useMemo(() => {
    const clone = scene.clone();
    
    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        
        // Compute vertex normals since the raw GLB only has POSITION attributes
        mesh.geometry.computeVertexNormals();
        
        // Assign a custom shader material that makes the chain silver and the pendant crystal pink
        mesh.material = new THREE.ShaderMaterial({
          vertexShader: `
            varying vec3 vPosition;
            varying vec3 vNormal;
            void main() {
              vPosition = position;
              vNormal = normalize(normalMatrix * normal);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
            }
          `,
          fragmentShader: `
            varying vec3 vPosition;
            varying vec3 vNormal;
            void main() {
              // Directional lighting
              vec3 lightDir1 = normalize(vec3(5.0, 5.0, 5.0));
              vec3 lightDir2 = normalize(vec3(-5.0, 5.0, -5.0));
              
              float diff1 = max(dot(vNormal, lightDir1), 0.0);
              float diff2 = max(dot(vNormal, lightDir2), 0.0);
              
              // Colors: silver for the chain (upper Y), pink for the teardrop pendant (lower Y)
              // Bounding box of model is Y: [-0.95, 0.95]
              // Pendant gem starts around Y < -0.52
              vec3 silverColor = vec3(0.92, 0.92, 0.95);
              vec3 pinkColor = vec3(0.87, 0.19, 0.39); // #DE3163
              
              float factor = smoothstep(-0.62, -0.52, vPosition.y);
              vec3 diffuseColor = mix(pinkColor, silverColor, factor);
              
              // Simple ambient + diffuse shading
              vec3 ambient = 0.35 * diffuseColor;
              vec3 diffuse = (0.5 * diff1 + 0.3 * diff2) * diffuseColor;
              
              // Specular highlights
              vec3 viewDir = vec3(0.0, 0.0, 1.0);
              vec3 halfDir = normalize(lightDir1 + viewDir);
              float spec = pow(max(dot(vNormal, halfDir), 0.0), 32.0);
              vec3 specular = vec3(0.8) * spec * 0.4;
              
              gl_FragColor = vec4(ambient + diffuse + specular, 1.0);
            }
          `
        });
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    
    return clone;
  }, [scene]);

  // Adjust parameters to fit a standard neck:
  // - scale: uniform scaling along width/height, but remove the 0.72 parent Y-scale squish on child local Z depth (so depth is scaled by 0.96 / 0.72 = 1.33)
  // - position: [0, -0.28, 0.28] (moves back by 0.28 inside parent space to hug the neck, and down by 0.28 to rest on chest/collarbones)
  // - rotation: [-Math.PI / 2, 0, 0] (inherits the parent group's forward tilt to lie flat on the chest)
  const scale: [number, number, number] = [0.96, 0.96, 0.96 / 0.72];
  const position: [number, number, number] = [0, -0.28, 0.28];
  const rotation: [number, number, number] = [-Math.PI / 2, 0, 0];

  return (
    <group position={position} rotation={rotation} scale={scale}>
      <primitive object={clonedScene} />
    </group>
  );
};

// --- Necklace Tracker ---
const NecklaceTryOn = ({
  product,
  landmarksRef,
  offset,
}: {
  product: Product;
  landmarksRef: React.RefObject<DetectionData | null>;
  offset: { y: number; z: number; scale: number; tilt: number };
}) => {
  const groupRef = useRef<THREE.Group>(null);
  const { camera, size } = useThree();

  // Smoothing refs
  const smoothedPosition = useRef<THREE.Vector3>(new THREE.Vector3());
  const smoothedQuaternion = useRef<THREE.Quaternion>(new THREE.Quaternion());
  const smoothedScale = useRef<THREE.Vector3>(new THREE.Vector3(1, 1, 1));
  const wasVisibleRef = useRef<boolean>(false);

  useFrame(() => {
    const data = landmarksRef.current;
    if (!groupRef.current) return;

    if (
      !data ||
      data.category !== "necklaces" ||
      !data.faceLandmarks ||
      data.faceLandmarks.length === 0
    ) {
      groupRef.current.visible = false;
      wasVisibleRef.current = false;
      return;
    }

    const lm = data.faceLandmarks;
    const lm152 = lm[152]; // Chin bottom
    const lm10 = lm[10]; // Forehead top
    const lm234 = lm[234]; // Left ear
    const lm454 = lm[454]; // Right ear

    if (!lm152 || !lm10 || !lm234 || !lm454) {
      groupRef.current.visible = false;
      wasVisibleRef.current = false;
      return;
    }

    groupRef.current.visible = true;

    // Project coordinates
    const p152 = get3DPosition(
      lm152,
      data.videoWidth,
      data.videoHeight,
      size,
      camera
    );
    const p10 = get3DPosition(
      lm10,
      data.videoWidth,
      data.videoHeight,
      size,
      camera
    );
    const p234 = get3DPosition(
      lm234,
      data.videoWidth,
      data.videoHeight,
      size,
      camera
    );
    const p454 = get3DPosition(
      lm454,
      data.videoWidth,
      data.videoHeight,
      size,
      camera
    );

    // Head rotation estimation (yaw, pitch, roll)
    const earVec = p454.clone().sub(p234).normalize();
    const headY = p10.clone().sub(p152).normalize();
    const headZ = new THREE.Vector3().crossVectors(earVec, headY).normalize();
    const headY_ortho = new THREE.Vector3().crossVectors(headZ, earVec).normalize();
    const rotationMatrix = new THREE.Matrix4().makeBasis(earVec, headY_ortho, headZ);
    const headQuat = new THREE.Quaternion().setFromRotationMatrix(rotationMatrix);

    const faceHeight = p10.distanceTo(p152);
    const faceWidth = p234.distanceTo(p454);

    // Anatomically accurate neck position (apply height and depth offsets directly in world coordinates)
    const neckX = (p234.x + p454.x) / 2;
    const neckZ = (p234.z + p454.z) / 2 + offset.z * faceHeight * 0.4;
    const neckY = p152.y - faceHeight * (0.22 - offset.y * 0.4);
    const targetPos = new THREE.Vector3(neckX, neckY, neckZ);

    // Scale relative to face width
    const necklaceRadius = faceWidth * 0.62 * product.scaleFactor * offset.scale;
    const targetScale = new THREE.Vector3(necklaceRadius, necklaceRadius * 0.72, necklaceRadius);

    // Extract head yaw and dampen by 50%
    const headEuler = new THREE.Euler().setFromQuaternion(headQuat, "YXZ");
    const dampenedYaw = headEuler.y * 0.5;

    // Combine base necklace rotation (laying flat and tilted) with the head yaw and user tilt offset
    const finalRotation = new THREE.Euler(Math.PI / 2 + 0.15 + offset.tilt, 0, dampenedYaw, "ZXY");
    const targetQuat = new THREE.Quaternion().setFromEuler(finalRotation);

    // Apply exponential smoothing
    if (!wasVisibleRef.current) {
      smoothedPosition.current.copy(targetPos);
      smoothedQuaternion.current.copy(targetQuat);
      smoothedScale.current.copy(targetScale);
      
      groupRef.current.position.copy(targetPos);
      groupRef.current.quaternion.copy(targetQuat);
      groupRef.current.scale.copy(targetScale);
      
      wasVisibleRef.current = true;
    } else {
      smoothedPosition.current.lerp(targetPos, 0.25);
      smoothedQuaternion.current.slerp(targetQuat, 0.2);
      smoothedScale.current.lerp(targetScale, 0.2);
      
      groupRef.current.position.copy(smoothedPosition.current);
      groupRef.current.quaternion.copy(smoothedQuaternion.current);
      groupRef.current.scale.copy(smoothedScale.current);
    }
  });

  return (
    <group ref={groupRef}>
      {/* Main Metal Chain Ring (hidden for GLB necklace which already has a chain) */}
      {product.id !== "n2" && (
        <mesh>
          <torusGeometry args={[1, product.thickness, 16, 64]} />
          <meshPhysicalMaterial
            color={product.color}
            metalness={0.95}
            roughness={0.15}
            clearcoat={1.0}
            clearcoatRoughness={0.05}
          />
        </mesh>
      )}

      {/* Neck Occluder: Oriented vertically (tilted with neck) and shifted backwards */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.4, 0]}>
        <cylinderGeometry args={[0.45, 0.45, 3, 32]} />
        <meshBasicMaterial colorWrite={false} depthWrite={true} />
      </mesh>

      {/* Dynamic Pendants (Inspired by User-Uploaded Images) */}

      {/* 1. Emerald Majesty (Silver + Emerald drops arranged symmetrically) */}
      {product.id === "n1" && (
        <group>
          {/* Symmetrical Emerald Drop Beads */}
          {[-0.4, -0.2, 0, 0.2, 0.4].map((thetaOffset, idx) => {
            const theta = Math.PI / 2 + thetaOffset;
            const x = Math.cos(theta);
            const y = Math.sin(theta);
            const isCenter = thetaOffset === 0;
            const sizeMultiplier = isCenter ? 1.4 : Math.abs(thetaOffset) > 0.3 ? 0.8 : 1.1;
            const dropOffset = isCenter ? 1.16 : 1.08;

            return (
              <group key={idx} position={[x * 1.02, y * 1.02, 0]}>
                {/* Silver Connector */}
                <mesh position={[0, (dropOffset - 1.02) / 2, 0]}>
                  <cylinderGeometry args={[0.015, 0.015, Math.abs(dropOffset - 1.02), 8]} />
                  <meshPhysicalMaterial 
                    color="#C0C0C0" 
                    metalness={0.95}
                    roughness={0.15}
                    clearcoat={1.0}
                  />
                </mesh>
                {/* Emerald Bead */}
                <mesh position={[0, dropOffset - 1.02, 0]}>
                  <sphereGeometry args={[0.06 * sizeMultiplier, 16, 16]} />
                  <meshPhysicalMaterial 
                    color="#097969" 
                    roughness={0.05}
                    transmission={0.7}
                    thickness={0.8}
                    ior={1.57}
                    clearcoat={1.0}
                  />
                </mesh>
              </group>
            );
          })}
        </group>
      )}

      {/* 2. Pink Teardrop Solitaire (GLB Model) */}
      {product.id === "n2" && (
        <React.Suspense fallback={
          <group position={[0, 1.02, 0]}>
            {/* Fallback procedural pendant while loading */}
            <mesh position={[0, 0.02, 0]}>
              <sphereGeometry args={[0.025, 16, 16]} />
              <meshPhongMaterial color="#C0C0C0" specular="#ffffff" shininess={90} />
            </mesh>
            <mesh position={[0, 0.12, 0]} rotation={[Math.PI, 0, 0]}>
              <coneGeometry args={[0.08, 0.22, 16]} />
              <meshPhongMaterial color="#DE3163" specular="#ffffff" shininess={100} />
            </mesh>
          </group>
        }>
          <PinkTeardropPendant />
        </React.Suspense>
      )}

      {/* 3. Vantara Heritage (Gold + Shield center + Emerald Drop) */}
      {product.id === "n3" && (
        <group position={[0, 1.02, 0]}>
          {/* Intricate Gold Center Shield */}
          <mesh position={[0, 0.06, 0]} scale={[1.1, 1.3, 0.7]}>
            <sphereGeometry args={[0.08, 16, 16]} />
            <meshPhysicalMaterial 
              color="#FFD700" 
              metalness={0.95}
              roughness={0.18}
              clearcoat={1.0}
            />
          </mesh>
          {/* Hanging Emerald drop */}
          <mesh position={[0, 0.22, 0]} rotation={[Math.PI, 0, 0]}>
            <coneGeometry args={[0.07, 0.18, 16]} />
            <meshPhysicalMaterial 
              color="#097969" 
              roughness={0.05}
              transmission={0.75}
              thickness={1.0}
              ior={1.57}
              clearcoat={1.0}
            />
          </mesh>
        </group>
      )}

      {/* 4. Rose Gold Essence (Small rose gold ball drop) */}
      {product.id === "n4" && (
        <group position={[0, 1.02, 0]}>
          <mesh position={[0, 0.03, 0]}>
            <cylinderGeometry args={[0.01, 0.01, 0.06, 8]} />
            <meshPhysicalMaterial 
              color="#B76E79" 
              metalness={0.95}
              roughness={0.15}
              clearcoat={1.0}
            />
          </mesh>
          <mesh position={[0, 0.08, 0]}>
            <sphereGeometry args={[0.05, 16, 16]} />
            <meshPhysicalMaterial 
              color="#B76E79" 
              metalness={0.95}
              roughness={0.12}
              clearcoat={1.0}
            />
          </mesh>
        </group>
      )}
    </group>
  );
};

// --- AR Scene Container ---
const ARScene = ({
  selectedProduct,
  landmarksRef,
  offsets,
}: {
  selectedProduct: Product;
  landmarksRef: React.RefObject<DetectionData | null>;
  offsets: {
    necklaces: { y: number; z: number; scale: number; tilt: number };
    rings: { scale: number; zOffset: number };
    earrings: { scale: number; yOffset: number };
  };
}) => {
  return (
    <>
      {selectedProduct.category === "rings" && (
        <RingTryOn product={selectedProduct} landmarksRef={landmarksRef} offset={offsets.rings} />
      )}
      {selectedProduct.category === "earrings" && (
        <EarringsTryOn product={selectedProduct} landmarksRef={landmarksRef} offset={offsets.earrings} />
      )}
      {selectedProduct.category === "necklaces" && (
        <NecklaceTryOn product={selectedProduct} landmarksRef={landmarksRef} offset={offsets.necklaces} />
      )}
    </>
  );
};

// ==========================================
// Error Boundary (React Class Component)
// ==========================================

class CanvasErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: any }
> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }

  componentDidCatch(error: any, errorInfo: any) {
    console.error("3D Canvas Error caught by boundary:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center p-6 bg-red-950/40 border border-red-500/30 backdrop-blur-md rounded-2xl max-w-md text-center pointer-events-auto">
          <span className="text-4xl mb-3">⚠️</span>
          <h3 className="text-lg font-semibold text-red-200 mb-1">
            Graphics Initialization Failed
          </h3>
          <p className="text-red-300/80 text-xs mb-4">
            Could not initialize the WebGL rendering context.
          </p>
          <pre className="text-[10px] text-red-400 bg-black/50 p-3 rounded-lg overflow-x-auto w-full text-left font-mono max-h-40">
            {this.state.error?.message || String(this.state.error)}
          </pre>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            className="mt-4 px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600 transition-colors text-xs font-semibold"
          >
            Try Again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ==========================================
// Main Client Component
// ==========================================

export default function TryOnCanvas() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const landmarksRef = useRef<DetectionData | null>(null);

  // References to keep landmarkers alive in memory
  const handLandmarkerRef = useRef<any>(null);
  const faceLandmarkerRef = useRef<any>(null);

  // States
  const [activeCategory, setActiveCategory] = useState<
    "rings" | "earrings" | "necklaces"
  >("rings");
  const [selectedProduct, setSelectedProduct] = useState<Product>(PRODUCTS[0]);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [layoutMode, setLayoutMode] = useState<"left" | "bottom">("left");

  // Alignment calibration offsets
  const [offsets, setOffsets] = useState({
    necklaces: { y: 0.0, z: 0.0, scale: 1.0, tilt: 0.0 },
    rings: { scale: 1.0, zOffset: 0.0 },
    earrings: { scale: 1.0, yOffset: 0.0 },
  });
  const [calibrationOpen, setCalibrationOpen] = useState(false);

  // Sync offsets with localStorage on mount
  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedNecklace = localStorage.getItem("luxe_try_necklace_offset");
      const savedRing = localStorage.getItem("luxe_try_ring_offset");
      const savedEarring = localStorage.getItem("luxe_try_earring_offset");

      setOffsets(prev => ({
        necklaces: savedNecklace ? { ...prev.necklaces, ...JSON.parse(savedNecklace) } : prev.necklaces,
        rings: savedRing ? { ...prev.rings, ...JSON.parse(savedRing) } : prev.rings,
        earrings: savedEarring ? { ...prev.earrings, ...JSON.parse(savedEarring) } : prev.earrings,
      }));
    }
  }, []);

  const updateOffsets = (category: "necklaces" | "rings" | "earrings", newVals: any) => {
    setOffsets(prev => {
      const updatedCat = { ...prev[category], ...newVals };
      const updated = { ...prev, [category]: updatedCat };
      localStorage.setItem(`luxe_try_${category.slice(0, -1)}_offset`, JSON.stringify(updatedCat));
      return updated;
    });
  };

  const resetOffsets = (category: "necklaces" | "rings" | "earrings") => {
    const defaults = {
      necklaces: { y: 0.0, z: 0.0, scale: 1.0, tilt: 0.0 },
      rings: { scale: 1.0, zOffset: 0.0 },
      earrings: { scale: 1.0, yOffset: 0.0 },
    };
    setOffsets(prev => {
      const updated = { ...prev, [category]: defaults[category] };
      localStorage.removeItem(`luxe_try_${category.slice(0, -1)}_offset`);
      return updated;
    });
  };

  const [modelLoaded, setModelLoaded] = useState(false);
  const [modelError, setModelError] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(
    "Loading AR packages..."
  );

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState(false);

  // Synchronize dynamic model loading
  useEffect(() => {
    let active = true;

    async function initMediaPipe() {
      try {
        if (!active) return;
        setLoadingProgress("Fetching MediaPipe vision library...");
        const mpVision = await import("@mediapipe/tasks-vision");
        const { FilesetResolver, HandLandmarker, FaceLandmarker } = mpVision;

        if (!active) return;
        setLoadingProgress("Initializing WebAssembly runtime...");
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
        );

        if (!active) return;
        setLoadingProgress("Loading Hand Tracking models...");
        const handLandmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          numHands: 1,
        });

        if (!active) return;
        setLoadingProgress("Loading Face Tracking models...");
        const faceLandmarker = await FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
            delegate: "GPU",
          },
          runningMode: "VIDEO",
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
          numFaces: 1,
        });

        if (!active) return;
        handLandmarkerRef.current = handLandmarker;
        faceLandmarkerRef.current = faceLandmarker;
        setModelLoaded(true);
      } catch (err) {
        console.error("Failed to load MediaPipe models:", err);
        if (active) {
          setModelError(true);
        }
      }
    }

    initMediaPipe();

    return () => {
      active = false;
      setModelLoaded(false);
      
      const handLM = handLandmarkerRef.current;
      const faceLM = faceLandmarkerRef.current;
      
      // Clear refs immediately to prevent the detection loop from using them
      handLandmarkerRef.current = null;
      faceLandmarkerRef.current = null;
      
      if (handLM) {
        try {
          handLM.close();
        } catch (e) {
          console.warn("Failed to close hand landmarker:", e);
        }
      }
      
      if (faceLM) {
        try {
          faceLM.close();
        } catch (e) {
          console.warn("Failed to close face landmarker:", e);
        }
      }
    };
  }, []);

  // Camera Access Setup
  useEffect(() => {
    let stream: MediaStream | null = null;
    let active = true;

    async function enableStream() {
      if (!videoRef.current) return;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            facingMode: "user",
          },
          audio: false,
        });

        if (!active) return;

        const video = videoRef.current;
        if (video) {
          // 1. Set event handler first to avoid race conditions
          video.onloadedmetadata = () => {
            if (active) {
              video.play().catch((err) => console.error("Error playing video:", err));
              setCameraActive(true);
            }
          };

          // 2. Set srcObject
          video.srcObject = stream;

          // 3. Fallback check: if metadata is already loaded or readyState is sufficient, play immediately
          if (video.readyState >= 1) {
            video.play().catch((err) => console.error("Error playing video:", err));
            setCameraActive(true);
          }
        }
      } catch (err) {
        console.error("Error launching webcam:", err);
        if (active) {
          setCameraError(true);
        }
      }
    }

    enableStream();

    return () => {
      active = false;
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  // Suppress harmless console warnings/info logs from MediaPipe and TensorFlow Lite
  useEffect(() => {
    const originalError = console.error;
    console.error = (...args: any[]) => {
      const msg = args[0];
      if (
        typeof msg === "string" &&
        (msg.includes("INFO: Created TensorFlow Lite") ||
         msg.includes("delegate for CPU") ||
         msg.includes("Sets FaceBlendshapesGraph acceleration") ||
         msg.includes("Using NORM_RECT without IMAGE_DIMENSIONS"))
      ) {
        // Log as informational log instead of console.error to avoid raising Console Runtime errors
        console.log("[MediaPipe Intercepted Info]:", ...args);
        return;
      }
      originalError.apply(console, args);
    };

    return () => {
      console.error = originalError;
    };
  }, []);

  // Performance-capped RequestAnimationFrame detection loop
  useEffect(() => {
    let animationFrameId: number;
    let lastFpsCheckTime = performance.now();
    let frameCount = 0;
    let currentFps = 60;
    let skipFrame = false;

    const runDetection = () => {
      // Check if landmarker is available for active category
      const trackerReady = 
        activeCategory === "rings" 
          ? handLandmarkerRef.current !== null 
          : faceLandmarkerRef.current !== null;

      // Don't run if tab is hidden, components are not ready, or landmarker was cleared/unloaded
      if (
        !videoRef.current ||
        !cameraActive ||
        !modelLoaded ||
        !trackerReady ||
        document.hidden
      ) {
        animationFrameId = requestAnimationFrame(runDetection);
        return;
      }

      // Check frame rate
      const now = performance.now();
      frameCount++;
      if (now - lastFpsCheckTime >= 1000) {
        currentFps = (frameCount * 1000) / (now - lastFpsCheckTime);
        frameCount = 0;
        lastFpsCheckTime = now;
      }

      // Drop every other frame if FPS drops below 20
      if (currentFps < 20) {
        skipFrame = !skipFrame;
        if (skipFrame) {
          animationFrameId = requestAnimationFrame(runDetection);
          return;
        }
      }

      // Check if video is streaming
      if (videoRef.current.readyState >= 2 && !videoRef.current.paused) {
        const timestamp = performance.now();

        try {
          if (activeCategory === "rings" && handLandmarkerRef.current) {
            const results = handLandmarkerRef.current.detectForVideo(
              videoRef.current,
              timestamp
            );
            const handLandmarks = results.landmarks && results.landmarks[0];
            landmarksRef.current = {
              category: "rings",
              handLandmarks,
              videoWidth: videoRef.current.videoWidth,
              videoHeight: videoRef.current.videoHeight,
            };
          } else if (
            (activeCategory === "earrings" || activeCategory === "necklaces") &&
            faceLandmarkerRef.current
          ) {
            const results = faceLandmarkerRef.current.detectForVideo(
              videoRef.current,
              timestamp
            );
            const faceLandmarks =
              results.faceLandmarks && results.faceLandmarks[0];
            landmarksRef.current = {
              category: activeCategory,
              faceLandmarks,
              videoWidth: videoRef.current.videoWidth,
              videoHeight: videoRef.current.videoHeight,
            };
          }
        } catch (err) {
          console.error("Detection exception inside loop:", err);
        }
      }

      animationFrameId = requestAnimationFrame(runDetection);
    };

    if (modelLoaded && cameraActive) {
      animationFrameId = requestAnimationFrame(runDetection);
    }

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [modelLoaded, cameraActive, activeCategory]);

  // Handle Tab / Category Change
  const selectCategory = (category: "rings" | "earrings" | "necklaces") => {
    setActiveCategory(category);
    // Automatically select the first item of the new category
    const defaultProduct = PRODUCTS.find((p) => p.category === category);
    if (defaultProduct) {
      setSelectedProduct(defaultProduct);
    }
    // Reset landmarks temporarily to prevent flashing previous categories
    landmarksRef.current = null;
  };

  // Render Loader / Fallbacks
  const isLoading = !modelLoaded || !cameraActive;

  if (cameraError) {
    return (
      <div 
        className="flex flex-col items-center justify-center min-h-screen bg-zinc-950 px-4 text-center"
        style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "100vh", width: "100vw", backgroundColor: "#09090b", padding: "16px", textAlign: "center" }}
      >
        <div 
          className="bg-zinc-900 border border-red-500/30 p-8 rounded-2xl max-w-md shadow-2xl backdrop-blur-md"
          style={{ backgroundColor: "#18181b", border: "1px solid rgba(239, 68, 68, 0.3)", padding: "32px", borderRadius: "16px", maxWidth: "28rem", width: "100%", backdropFilter: "blur(12px)" }}
        >
          <div className="w-16 h-16 bg-red-500/10 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4 border border-red-500/20">
            <svg
              className="w-8 h-8"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              style={{ width: "32px", height: "32px", color: "#ef4444" }}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
              />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-zinc-100 mb-2" style={{ color: "#f4f4f5", fontSize: "1.25rem", fontWeight: "bold", marginBottom: "8px" }}>
            Camera Access Required
          </h2>
          <p className="text-zinc-400 text-sm mb-6 leading-relaxed" style={{ color: "#a1a1aa", fontSize: "0.875rem", lineHeight: 1.625, marginBottom: "24px" }}>
            We need your camera to project the 3D jewelry onto your body in real time. Please grant camera access and refresh.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="w-full py-3 bg-yellow-500 hover:bg-yellow-600 active:bg-yellow-700 text-zinc-950 font-semibold rounded-xl transition-all shadow-lg shadow-yellow-500/20"
            style={{ width: "100%", padding: "12px", backgroundColor: "#eab308", color: "#09090b", fontWeight: "600", borderRadius: "12px", border: "none", cursor: "pointer" }}
          >
            Refresh Page
          </button>
        </div>
      </div>
    );
  }

  if (modelError) {
    return (
      <div 
        className="flex flex-col items-center justify-center min-h-screen bg-zinc-950 px-4 text-center"
        style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "100vh", width: "100vw", backgroundColor: "#09090b", padding: "16px", textAlign: "center" }}
      >
        <div 
          className="bg-zinc-900 border border-yellow-600/30 p-8 rounded-2xl max-w-md shadow-2xl backdrop-blur-md"
          style={{ backgroundColor: "#18181b", border: "1px solid rgba(202, 138, 4, 0.3)", padding: "32px", borderRadius: "16px", maxWidth: "28rem", width: "100%", backdropFilter: "blur(12px)" }}
        >
          <div className="w-16 h-16 bg-yellow-500/10 text-yellow-500 rounded-full flex items-center justify-center mx-auto mb-4 border border-yellow-500/20">
            <svg
              className="w-8 h-8"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              style={{ width: "32px", height: "32px", color: "#eab308" }}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
              />
            </svg>
          </div>
          <h2 className="text-xl font-bold text-zinc-100 mb-2" style={{ color: "#f4f4f5", fontSize: "1.25rem", fontWeight: "bold", marginBottom: "8px" }}>
            AR Engine Unavailable
          </h2>
          <p className="text-zinc-400 text-sm mb-6 leading-relaxed" style={{ color: "#a1a1aa", fontSize: "0.875rem", lineHeight: 1.625, marginBottom: "24px" }}>
            The computer vision engine failed to boot. AR features are unavailable in this browser. Please ensure your browser supports WebAssembly and WebGL.
          </p>
          <button
            onClick={() => window.location.reload()}
            className="w-full py-3 bg-zinc-800 hover:bg-zinc-700 active:bg-zinc-650 text-white font-semibold rounded-xl transition-all"
            style={{ width: "100%", padding: "12px", backgroundColor: "#27272a", color: "#ffffff", fontWeight: "600", borderRadius: "12px", border: "none", cursor: "pointer" }}
          >
            Retry Loading
          </button>
        </div>
      </div>
    );
  }

  // Active Category Products
  const activeProducts = PRODUCTS.filter((p) => p.category === activeCategory);

  return (
    <div 
      className="relative w-full h-full overflow-hidden bg-black select-none"
      style={{ position: "relative", width: "100%", height: "100%", minHeight: "100vh", overflow: "hidden", backgroundColor: "black", userSelect: "none" }}
    >
      {/* 1. Full-Screen Background Webcam Feed */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className="absolute inset-0 w-full h-full object-cover scale-x-[-1]"
        style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", objectFit: "cover", transform: "scaleX(-1)" }}
      />

      {/* Glassmorphic Dark Overlay to soften the camera background */}
      <div 
        className="absolute inset-0 bg-black/15 pointer-events-none" 
        style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", backgroundColor: "rgba(0, 0, 0, 0.15)", pointerEvents: "none" }}
      />

      {/* 2. Transparent Three.js Canvas Overlay */}
      {!isLoading && (
        <div 
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 10 }}
        >
          <CanvasErrorBoundary>
            <Canvas
              gl={{ alpha: true, antialias: true }}
              camera={{ fov: 50, near: 0.1, far: 100, position: [0, 0, 5] }}
              className="w-full h-full"
              style={{ width: "100%", height: "100%" }}
            >
              <ambientLight intensity={0.5} />
              <hemisphereLight intensity={0.6} color="#ffffff" groundColor="#444444" />
              <directionalLight intensity={1.2} position={[5, 5, 5]} />
              <directionalLight intensity={0.8} position={[-5, 5, -5]} />
              <Environment preset="studio" />
              <React.Suspense fallback={null}>
                <ARScene
                  selectedProduct={selectedProduct}
                  landmarksRef={landmarksRef}
                  offsets={offsets}
                />
              </React.Suspense>
            </Canvas>
          </CanvasErrorBoundary>
        </div>
      )}

      {/* 3. Luxe Branding Header */}
      <header 
        className="absolute top-6 left-1/2 -translate-x-1/2 w-[90%] max-w-lg z-20 pointer-events-none"
        style={{ position: "absolute", top: "24px", left: "50%", transform: "translateX(-50%)", width: "90%", maxWidth: "32rem", zIndex: 20, pointerEvents: "none" }}
      >
        <div className="bg-black/45 backdrop-blur-xl border border-white/10 px-5 py-3 rounded-full flex items-center justify-between shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-yellow-500 to-amber-300 flex items-center justify-center text-zinc-950 font-bold text-sm shadow-md">
              L
            </div>
            <div>
              <h1 className="text-white text-sm font-bold tracking-widest uppercase">
                LuxeTry <span className="text-yellow-400">AR</span>
              </h1>
              <p className="text-[10px] text-zinc-400 font-medium leading-none">
                Interactive Jewelry Showroom
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4 pointer-events-auto">
            {/* Live Indicator */}
            <div className="flex items-center gap-1.5 opacity-85">
              <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
              <span className="text-[9px] font-bold text-zinc-400 tracking-wider uppercase">
                Live
              </span>
            </div>
            
            {/* Switch Layout Toggle */}
            <div className="flex bg-white/5 p-0.5 rounded-lg border border-white/5 text-[9px] font-bold">
              <button
                onClick={() => { setLayoutMode("left"); setSidebarOpen(true); }}
                className={`px-2 py-1 rounded transition-all cursor-pointer uppercase tracking-wider ${
                  layoutMode === "left"
                    ? "bg-yellow-500 text-zinc-950 font-extrabold"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Sidebar
              </button>
              <button
                onClick={() => { setLayoutMode("bottom"); setSidebarOpen(true); }}
                className={`px-2 py-1 rounded transition-all cursor-pointer uppercase tracking-wider ${
                  layoutMode === "bottom"
                    ? "bg-yellow-500 text-zinc-950 font-extrabold"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Bottom
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* 4. Global Async Loader screen */}
      {isLoading && (
        <div 
          className="absolute inset-0 bg-zinc-950/85 backdrop-blur-md flex flex-col items-center justify-center z-50"
          style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%", backgroundColor: "rgba(9, 9, 11, 0.9)", backdropFilter: "blur(8px)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", zIndex: 50 }}
        >
          <div className="relative flex items-center justify-center mb-6">
            {/* Double spinning luxury-style circles */}
            <div className="w-16 h-16 border-2 border-dashed border-yellow-500/20 rounded-full animate-spin [animation-duration:15s]" />
            <div className="absolute w-12 h-12 border-2 border-t-yellow-400 border-r-yellow-400/30 border-b-transparent border-l-transparent rounded-full animate-spin [animation-duration:1s]" />
            <span className="absolute text-yellow-400 text-lg">💎</span>
          </div>
          <h2 className="text-xl font-bold tracking-widest text-white uppercase">
            Initializing Engine
          </h2>
          <p className="text-zinc-400 text-xs font-mono mt-2 min-h-5 animate-pulse">
            {loadingProgress}
          </p>
        </div>
      )}

      {/* 5. AR Product Drawer & Controls (Collapsible Left Sidebar or Bottom Panel) */}
      {!isLoading && (
        <div 
          className="absolute z-20 pointer-events-none"
          style={
            layoutMode === "left"
              ? {
                  position: "absolute",
                  top: "12%",
                  left: "24px",
                  height: "76%",
                  width: "280px",
                  transform: sidebarOpen ? "translateX(0)" : "translateX(-304px)",
                  transition: "transform 0.4s cubic-bezier(0.16, 1, 0.3, 1), top 0.4s, left 0.4s, width 0.4s, height 0.4s",
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                  zIndex: 30
                }
              : {
                  position: "absolute",
                  bottom: "24px",
                  left: "50%",
                  width: "95%",
                  maxWidth: "540px",
                  height: "auto",
                  maxHeight: "35%",
                  transform: sidebarOpen ? "translateX(-50%)" : "translate(-50%, calc(100% + 40px))",
                  transition: "transform 0.4s cubic-bezier(0.16, 1, 0.3, 1), bottom 0.4s, left 0.4s, width 0.4s, height 0.4s",
                  display: "flex",
                  flexDirection: "column",
                  gap: "12px",
                  zIndex: 30
                }
          }
        >
          {/* Sidebar / Bottom Panel Content */}
          <div 
            className="bg-black/55 backdrop-blur-xl border border-white/10 rounded-2xl p-5 shadow-2xl flex flex-col overflow-hidden pointer-events-auto"
            style={{ height: "100%", width: "100%" }}
          >
            {/* Category Switcher Section */}
            <div className={`flex flex-col gap-1.5 flex-shrink-0 ${layoutMode === "left" ? "mb-4" : "mb-2.5"}`}>
              <span className="text-[10px] font-bold text-zinc-400 tracking-wider uppercase px-1">
                Category
              </span>
              <div 
                className={
                  layoutMode === "left"
                    ? "flex flex-col gap-1.5 bg-black/30 p-1.5 rounded-xl border border-white/5"
                    : "flex flex-row gap-1.5 bg-black/30 p-1 rounded-xl border border-white/5"
                }
              >
                {(["rings", "earrings", "necklaces"] as const).map((cat) => {
                  const isActive = activeCategory === cat;
                  return (
                    <button
                      key={cat}
                      onClick={() => selectCategory(cat)}
                      className={`py-2 px-3 rounded-lg text-xs font-bold tracking-widest uppercase transition-all duration-300 text-left cursor-pointer ${
                        layoutMode === "left" ? "w-full" : "flex-1 text-center py-1.5"
                      } ${
                        isActive
                          ? "bg-gradient-to-r from-yellow-500 to-amber-400 text-zinc-950 shadow-md font-extrabold"
                          : "text-zinc-400 hover:text-white hover:bg-white/5"
                      }`}
                    >
                      {cat === "rings" && "💍 Rings"}
                      {cat === "earrings" && "💎 Earrings"}
                      {cat === "necklaces" && "📿 Necklaces"}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Product Variant Selector */}
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="flex items-center justify-between mb-3 flex-shrink-0 px-1">
                <span className="text-[10px] font-bold text-zinc-400 tracking-wider uppercase">
                  Select Model
                </span>
                <span className="text-[10px] font-mono text-yellow-400 font-bold">
                  {activeProducts.length} Variants
                </span>
              </div>
              
              {/* Product cards list */}
              <div 
                className={
                  layoutMode === "left"
                    ? "flex-1 overflow-y-auto pr-1 flex flex-col gap-2.5 scrollbar-thin scrollbar-thumb-zinc-800 scrollbar-track-transparent"
                    : "w-full overflow-x-auto pb-1 flex flex-row gap-2.5 scrollbar-thin scrollbar-thumb-zinc-800 scrollbar-track-transparent"
                }
              >
                {activeProducts.map((product) => {
                  const isSelected = selectedProduct.id === product.id;
                  return (
                    <button
                      key={product.id}
                      onClick={() => setSelectedProduct(product)}
                      className={`rounded-xl border text-left transition-all duration-300 relative flex items-center gap-3 overflow-hidden cursor-pointer ${
                        layoutMode === "left" 
                          ? "w-full p-3" 
                          : "w-[135px] flex-shrink-0 flex-col text-center items-center py-2 px-1 gap-1.5"
                      } ${
                        isSelected
                          ? "bg-gradient-to-r from-yellow-500/25 to-yellow-600/10 border-yellow-400 shadow-[0_0_12px_rgba(234,179,8,0.15)] scale-[1.01]"
                          : "bg-white/5 border-white/5 hover:bg-white/10 hover:border-white/10"
                      }`}
                    >
                      {/* Badge Icon */}
                      <div className={`w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center text-sm ${
                        isSelected
                          ? "bg-yellow-400 text-zinc-950 font-bold"
                          : "bg-zinc-800 text-zinc-200"
                      }`}>
                        {product.emoji}
                      </div>
                      
                      {/* Name / Price */}
                      <div className={layoutMode === "left" ? "flex-1 min-w-0" : "w-full min-w-0 text-center"}>
                        <div className="text-xs font-extrabold text-white truncate px-0.5">
                          {product.name}
                        </div>
                        <div className="text-[10px] font-bold text-yellow-400/90 mt-0.5">
                          {product.price}
                        </div>
                      </div>
                      
                      {isSelected && layoutMode === "left" && (
                        <div className="w-1.5 h-1.5 rounded-full bg-yellow-400" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Toggle Tab Button (collapses/expands sidebar/drawer) */}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="absolute bg-black/65 backdrop-blur-xl border border-white/10 flex items-center justify-center text-white hover:text-yellow-400 transition-colors shadow-2xl pointer-events-auto cursor-pointer"
            style={
              layoutMode === "left"
                ? {
                    position: "absolute",
                    top: "50%",
                    right: "-40px",
                    transform: "translateY(-50%)",
                    width: "40px",
                    height: "56px",
                    borderRadius: "0 12px 12px 0",
                    borderLeft: "none",
                    zIndex: 35
                  }
                : {
                    position: "absolute",
                    top: "-36px",
                    left: "50%",
                    transform: "translateX(-50%)",
                    width: "56px",
                    height: "36px",
                    borderRadius: "12px 12px 0 0",
                    borderBottom: "none",
                    zIndex: 35
                  }
            }
          >
            <span style={{ fontSize: "14px", fontWeight: "bold" }}>
              {layoutMode === "left"
                ? sidebarOpen ? "◀" : "▶"
                : sidebarOpen ? "▼" : "▲"}
            </span>
          </button>
        </div>
      )}

      {/* 6. Calibration Toggle Button */}
      {!isLoading && (
        <button
          onClick={() => setCalibrationOpen(!calibrationOpen)}
          className={`absolute z-30 w-11 h-11 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-xl border flex items-center justify-center text-white active:scale-95 transition-all shadow-2xl pointer-events-auto cursor-pointer ${
            calibrationOpen 
              ? "border-yellow-400 text-yellow-400" 
              : "border-white/10 text-zinc-400 hover:text-white"
          }`}
          style={{ 
            position: "absolute", 
            right: "24px", 
            top: layoutMode === "left" ? "24px" : "120px", 
            zIndex: 40 
          }}
          title="Adjust Jewelry Placement"
        >
          <span style={{ fontSize: "16px" }}>⚙️</span>
        </button>
      )}

      {/* 7. Slide-In Calibration Panel */}
      {!isLoading && (
        <div
          className="absolute z-40 pointer-events-none"
          style={{
            position: "absolute",
            top: "12%",
            right: "24px",
            height: "76%",
            width: "280px",
            transform: calibrationOpen ? "translateX(0)" : "translateX(328px)",
            transition: "transform 0.4s cubic-bezier(0.16, 1, 0.3, 1)",
            zIndex: 40
          }}
        >
          <div className="bg-black/65 backdrop-blur-2xl border border-white/10 rounded-2xl p-5 shadow-2xl flex flex-col h-full overflow-hidden pointer-events-auto text-left">
            <div className="flex items-center justify-between mb-4 flex-shrink-0 border-b border-white/10 pb-3">
              <div>
                <h3 className="text-white text-xs font-extrabold uppercase tracking-wider">
                  Fit Adjustment
                </h3>
                <p className="text-[9px] text-zinc-400 font-medium">
                  Calibrate for your camera angle
                </p>
              </div>
              <button
                onClick={() => setCalibrationOpen(false)}
                className="text-zinc-400 hover:text-white text-[10px] font-bold uppercase tracking-wider cursor-pointer"
              >
                Close
              </button>
            </div>

            {/* Sliders Container */}
            <div className="flex-1 overflow-y-auto pr-1 flex flex-col gap-4 scrollbar-thin scrollbar-thumb-zinc-800 scrollbar-track-transparent">
              {activeCategory === "necklaces" && (
                <>
                  {/* Height Slider */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      <span>Height Offset (Y)</span>
                      <span className="font-mono text-yellow-400">
                        {offsets.necklaces.y > 0 ? `+${offsets.necklaces.y.toFixed(2)}` : offsets.necklaces.y.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="-0.6"
                      max="0.6"
                      step="0.01"
                      value={offsets.necklaces.y}
                      onChange={(e) => updateOffsets("necklaces", { y: parseFloat(e.target.value) })}
                      className="w-full accent-yellow-400 h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>

                  {/* Depth Slider */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      <span>Depth Offset (Z)</span>
                      <span className="font-mono text-yellow-400">
                        {offsets.necklaces.z > 0 ? `+${offsets.necklaces.z.toFixed(2)}` : offsets.necklaces.z.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="-0.6"
                      max="0.6"
                      step="0.01"
                      value={offsets.necklaces.z}
                      onChange={(e) => updateOffsets("necklaces", { z: parseFloat(e.target.value) })}
                      className="w-full accent-yellow-400 h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>

                  {/* Scale Slider */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      <span>Scale Modifier</span>
                      <span className="font-mono text-yellow-400">
                        x{offsets.necklaces.scale.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.6"
                      max="1.6"
                      step="0.01"
                      value={offsets.necklaces.scale}
                      onChange={(e) => updateOffsets("necklaces", { scale: parseFloat(e.target.value) })}
                      className="w-full accent-yellow-400 h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>

                  {/* Tilt Slider */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      <span>Tilt (Pitch)</span>
                      <span className="font-mono text-yellow-400">
                        {(offsets.necklaces.tilt * (180 / Math.PI)).toFixed(1)}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min="-0.5"
                      max="0.5"
                      step="0.01"
                      value={offsets.necklaces.tilt}
                      onChange={(e) => updateOffsets("necklaces", { tilt: parseFloat(e.target.value) })}
                      className="w-full accent-yellow-400 h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                </>
              )}

              {activeCategory === "rings" && (
                <>
                  {/* Scale Slider */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      <span>Scale Modifier</span>
                      <span className="font-mono text-yellow-400">
                        x{offsets.rings.scale.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.6"
                      max="1.6"
                      step="0.01"
                      value={offsets.rings.scale}
                      onChange={(e) => updateOffsets("rings", { scale: parseFloat(e.target.value) })}
                      className="w-full accent-yellow-400 h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>

                  {/* Finger Slide Slider */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      <span>Finger Slide</span>
                      <span className="font-mono text-yellow-400">
                        {offsets.rings.zOffset > 0 ? `+${offsets.rings.zOffset.toFixed(2)}` : offsets.rings.zOffset.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="-0.3"
                      max="0.3"
                      step="0.01"
                      value={offsets.rings.zOffset}
                      onChange={(e) => updateOffsets("rings", { zOffset: parseFloat(e.target.value) })}
                      className="w-full accent-yellow-400 h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                </>
              )}

              {activeCategory === "earrings" && (
                <>
                  {/* Scale Slider */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      <span>Scale Modifier</span>
                      <span className="font-mono text-yellow-400">
                        x{offsets.earrings.scale.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0.6"
                      max="1.6"
                      step="0.01"
                      value={offsets.earrings.scale}
                      onChange={(e) => updateOffsets("earrings", { scale: parseFloat(e.target.value) })}
                      className="w-full accent-yellow-400 h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>

                  {/* Lobe Drop Slider */}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      <span>Lobe Drop</span>
                      <span className="font-mono text-yellow-400">
                        {offsets.earrings.yOffset > 0 ? `+${offsets.earrings.yOffset.toFixed(2)}` : offsets.earrings.yOffset.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min="-0.1"
                      max="0.1"
                      step="0.01"
                      value={offsets.earrings.yOffset}
                      onChange={(e) => updateOffsets("earrings", { yOffset: parseFloat(e.target.value) })}
                      className="w-full accent-yellow-400 h-1.5 bg-zinc-800 rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Reset Button */}
            <button
              onClick={() => resetOffsets(activeCategory)}
              className="mt-5 w-full py-2 border border-yellow-500/20 hover:border-yellow-500/50 hover:bg-yellow-500/5 text-yellow-400 text-xs font-bold uppercase tracking-widest rounded-xl transition-all duration-300 cursor-pointer"
            >
              Reset Defaults
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
