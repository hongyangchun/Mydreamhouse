/**
 * 4 Bright, Sunlit, Radically Distinct Architectural Styles
 * Each card switches Roof Geometry + Exterior Wall Cladding + 3D Window Style +
 * 3D Ground Lamps & Kelvin Color Temp + Terrace/Deck/Paving/Pavilion/Water + Driveway.
 */
export const DEFAULT_ESTATE_STYLE = 'jiangnan';

const BASE_MAT_NAMES = [
  'PlasterWhite', 'RoofMetalStandingSeam', 'RoofSlateTile', 'RoofRidgeDark', 'DarkBronzeFrame',
  'PavilionRedTile', 'PavilionPillarRed', 'WoodTeakDeck', 'WoodCedar', 'WoodWalnut',
  'WoodOakFloor', 'BluestonePaver', 'AsphaltRoad', 'BoulderRock', 'PlinthGranite',
  'TravertineStone', 'MarbleWhite', 'TileBathGrey', 'ZenRakedGravel',
  'FabricLinen', 'FabricSage', 'FabricTerracotta', 'FabricCharcoal',
];

// Each entry: string color OR [color, roughness, metalness?]
function expandMaterials(rows, extras = {}) {
  const out = {};
  BASE_MAT_NAMES.forEach((name, i) => {
    const entry = rows[i];
    if (typeof entry === 'string') {
      out[name] = { color: entry };
    } else {
      const [color, roughness, metalness] = entry;
      out[name] = metalness !== undefined ? { color, roughness, metalness } : { color, roughness };
    }
  });
  return { ...out, ...extras };
}

export const ESTATE_STYLES = {
  jiangnan: {
    label: '江南苏韵 · 明雅粉墙',
    shortLabel: '江南苏韵',
    roofTag: '银青黛瓦 · 雕花窗 · 石灯笼',
    roofCollectionKey: 'roofJiangnan',
    styleCollectionKey: 'styleJiangnan',
    swatches: ['#ffffff', '#9eb2c4', '#a62e24'],
    wallMapSource: 'plaster', deckMapSource: 'teak', paverMapSource: 'stone_path',
    roofMetalMapSource: 'none', pavilionUsesSlateMap: true,
    lampColor: '#ffad54', coveColor: '#ffbc6e', artLakeColor: 0x11606e,
    carportGlass: { color: '#5c6b78', opacity: 0.44, roughness: 0.12 },
    materials: expandMaterials([
      ['#ffffff', 0.74], ['#788898', 0.44, 0.42], '#bcccd9', ['#82909e', 0.72], ['#4c525a', 0.36, 0.60],
      '#b8c8d8', ['#a62e24', 0.30], ['#d4b08c', 0.70], '#dfa97c', '#b58c68',
      '#e6d8c4', ['#9fb6c8', 0.72], ['#788490', 0.82], '#8a949c', ['#c4ccd4', 0.68],
      ['#ebe9e2', 0.56], ['#f5f4f0', 0.24], ['#d4d8dc', 0.42], ['#e8e6e0', 0.90],
      '#f2efe8', '#7b9990', '#a84a3c', '#58626e',
    ]),
  },
  nordic: {
    label: '北欧森居 · 墨松焦木',
    shortLabel: '北欧森居',
    roofTag: '墨松铜顶 · 焦木格栅 · 暖铜灯',
    roofCollectionKey: 'roofAman',
    styleCollectionKey: 'styleNordic',
    swatches: ['#254a3d', '#9e6a40', '#2b2f2e'],
    wallMapSource: 'teak', deckMapSource: 'teak', paverMapSource: 'granite',
    roofMetalMapSource: 'none', pavilionUsesSlateMap: true,
    lampColor: '#ffbe73', coveColor: '#ffd08e', artLakeColor: 0x105b66,
    carportGlass: { color: '#395248', opacity: 0.48, roughness: 0.14 },
    materials: expandMaterials([
      ['#be8658', 0.74], ['#254a3d', 0.50, 0.28], '#466c5c', ['#2f453c', 0.74], ['#282c2b', 0.46, 0.42],
      '#4c7b69', ['#7a5234', 0.48], ['#b8946e', 0.72], '#9a6842', '#7d5d43',
      '#cfa982', ['#636966', 0.78], ['#7a7e7c', 0.84], '#7d807a', ['#767a76', 0.74],
      ['#ada79c', 0.66], ['#ddd8ce', 0.30], ['#8c8d88', 0.50], ['#a9a69d', 0.92],
      '#ded6c8', '#4f7361', '#a8603c', '#3c4340',
    ], { NordicCreamTrim: { color: '#2b2f2e', roughness: 0.48, metalness: 0.32 } }),
  },
  tuscan: {
    label: '托斯卡纳 · 暖赭陶瓦',
    shortLabel: '托斯卡纳',
    roofTag: '陶红瓦顶 · 拱券百叶 · 铁艺灯',
    roofCollectionKey: 'roofAman',
    styleCollectionKey: 'styleTuscan',
    swatches: ['#dea46e', '#d46842', '#5b724f'],
    wallMapSource: 'plaster', deckMapSource: 'teak', paverMapSource: 'stone_path',
    roofMetalMapSource: 'red_tile', pavilionUsesSlateMap: false,
    lampColor: '#ffbb5c', coveColor: '#ffc978', artLakeColor: 0x18889e,
    carportGlass: { color: '#8a6544', opacity: 0.44, roughness: 0.12 },
    materials: expandMaterials([
      ['#dea46e', 0.78], ['#d46842', 0.68, 0.06], '#cc6440', ['#994d32', 0.74], ['#735038', 0.38, 0.45],
      '#d6653f', ['#ede0ca', 0.50], ['#d49e68', 0.68], '#dea974', '#b07b50',
      '#ecd6b8', ['#f0cc94', 0.76], ['#a89278', 0.84], '#b89e7e', ['#d2b992', 0.70],
      ['#f3e3c6', 0.62], ['#f6ebd8', 0.24], ['#e2cfa8', 0.46], ['#efe0c2', 0.90],
      '#f5ead6', '#738967', '#c4603c', '#695648',
    ]),
  },
  modern: {
    label: '现代灰墅 · 清水钛金',
    shortLabel: '现代灰墅',
    roofTag: '清水平顶 · 枪灰挑檐 · 几何灯',
    roofCollectionKey: 'roofModern',
    styleCollectionKey: 'styleConcrete',
    swatches: ['#8f9499', '#383e46', '#c49668'],
    wallMapSource: 'plaster', deckMapSource: 'granite', paverMapSource: 'granite',
    roofMetalMapSource: 'none', pavilionUsesSlateMap: true,
    lampColor: '#ffe4bd', coveColor: '#ffebd0', artLakeColor: 0x116d82,
    carportGlass: { color: '#47505a', opacity: 0.46, roughness: 0.10 },
    materials: expandMaterials([
      ['#a3a9b0', 0.84], ['#494f56', 0.38, 0.56], '#727982', ['#63686f', 0.78], ['#343940', 0.34, 0.68],
      '#6e757e', ['#494f57', 0.34], ['#7c8187', 0.70], '#cfa070', '#87715c',
      '#bca892', ['#5a6068', 0.76], ['#6c727a', 0.80], '#82868c', ['#6d7278', 0.70],
      ['#a8aeb4', 0.64], ['#d4d6d8', 0.28], ['#8a8f96', 0.44], ['#9ba0a6', 0.90],
      '#cfd2d4', '#627875', '#b07856', '#3e434a',
    ], { ChampagneMetal: { color: '#464c54', roughness: 0.30, metalness: 0.74 } }),
  },
};
