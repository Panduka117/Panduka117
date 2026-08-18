import * as THREE from 'three';

// =====================================================================
//  Materials - the colour palette of the colony.
// ---------------------------------------------------------------------
//  Keeping every material in one file gives the game a consistent look
//  and means you can restyle the whole colony by editing this one file.
//
//  Art direction: early-2000s sci-fi. Flat-ish surfaces, a limited
//  palette, and bright emissive strips that glow against the haze.
// =====================================================================

const std = (color, roughness = 0.85, metalness = 0.0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

// A material that appears to glow. Used for lights, panels and signage.
const glow = (color, intensity = 1.0) =>
  new THREE.MeshStandardMaterial({
    color: 0x000000,
    emissive: color,
    emissiveIntensity: intensity,
    roughness: 1.0,
  });

export const MAT = {
  // --- Structures ---
  hullLight:  std(0x9aa3ab, 0.7, 0.15),  // main panelling
  hullMid:    std(0x6d757c, 0.75, 0.15),
  hullDark:   std(0x40474e, 0.8, 0.2),
  concrete:   std(0x7c756a, 0.95),
  rustMetal:  std(0x8a6247, 0.9, 0.25),

  // --- Accents ---
  hazardOrange: std(0xd4703a, 0.7),
  militaryGreen: std(0x59674f, 0.85),

  // --- Ground ---
  terrain:    std(0x6f6559, 1.0),
  road:       std(0x35383d, 0.95),
  roadLine:   std(0xb9a76a, 0.8),

  // --- Emissive / glowing ---
  glowTeal:   glow(0x4fd6d0, 1.6),
  glowAmber:  glow(0xffa33c, 1.8),
  glowRed:    glow(0xff4a3d, 1.5),

  // --- Props ---
  crate:      std(0x5c6a5e, 0.85),
  crateAlt:   std(0x77685a, 0.85),
  glass:      new THREE.MeshStandardMaterial({
                color: 0x2e4d5c, roughness: 0.25, metalness: 0.6,
                transparent: true, opacity: 0.75,
              }),
};
