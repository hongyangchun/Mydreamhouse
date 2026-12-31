/**
 * Building interior exclusion volumes (Three.js Y-up: x = bx, y = bz, z = -by)
 * so outdoor seasonal/weather particles (sakura petals, snow, autumn leaves, rain, fireflies)
 * stay strictly outdoors in the courtyard, terraces, and lakeside forest.
 */
export const INDOOR_EXCLUSION_BOXES = Object.freeze([
  // 1F North main wing (foyer, bath1, living, north gallery, guestBed, eastCorridor, elderSuite, bath2)
  Object.freeze({ id: 'main1F', minX: -13.35, maxX: 13.35, minY: -0.1, maxY: 4.15, minZ: -14.85, maxZ: -6.65 }),
  // 1F West wing (laundry, westHall, kitchen, lakeside dining)
  Object.freeze({ id: 'westWing1F', minX: -13.35, maxX: -7.05, minY: -0.1, maxY: 4.30, minZ: -7.10, maxZ: 4.85 }),
  // 1F East wing (1F study, gym)
  Object.freeze({ id: 'eastWing1F', minX: 7.05, maxX: 13.35, minY: -0.1, maxY: 4.30, minZ: -7.10, maxZ: 4.85 }),
  // 2F main enclosed wing + pitched roof attic above (masterBed, closet, bath4, familyTea, eastSuite, bath5)
  Object.freeze({ id: 'main2F', minX: -10.35, maxX: 11.95, minY: 3.70, maxY: 9.25, minZ: -14.85, maxZ: -6.85 }),
  // Treehouse study cabin & roofed deck
  Object.freeze({ id: 'treehouseCabin', minX: 7.35, maxX: 15.05, minY: 3.75, maxY: 8.15, minZ: -25.65, maxZ: -17.95 }),
]);

export function isInsideIndoorExclusion(x, y, z) {
  for (let i = 0; i < INDOOR_EXCLUSION_BOXES.length; i++) {
    const b = INDOOR_EXCLUSION_BOXES[i];
    if (x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY && z >= b.minZ && z <= b.maxZ) {
      return true;
    }
  }
  return false;
}

export function sampleOutdoorPosition(generator, maxAttempts = 24, fallback = [0.0, 5.0, 2.5]) {
  for (let i = 0; i < maxAttempts; i++) {
    const pt = generator();
    if (!isInsideIndoorExclusion(pt[0], pt[1], pt[2])) return pt;
  }
  return [...fallback];
}
