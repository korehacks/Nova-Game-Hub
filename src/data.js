// Demo library is used only when Steam cannot be detected.
// Real games are read from local Steam manifests and Steam's owned-library cache.
export const DEMO_LIBRARY = [
  { appid: '1091500', name: 'Cyberpunk 2077', installed: true, owned: true, libraryFolder: 'Demo data' },
  { appid: '1086940', name: "Baldur's Gate 3", installed: false, owned: true, libraryFolder: 'Demo data' },
  { appid: '2358720', name: 'Black Myth: Wukong', installed: true, owned: true, libraryFolder: 'Demo data' },
  { appid: '1245620', name: 'ELDEN RING', installed: false, owned: true, libraryFolder: 'Demo data' },
  { appid: '1174180', name: 'Red Dead Redemption 2', installed: false, owned: true, libraryFolder: 'Demo data' },
  { appid: '1903340', name: 'Clair Obscur: Expedition 33', installed: false, owned: true, libraryFolder: 'Demo data' },
];

// Curated Steam catalogue shown on the Store page. All actions open the
// official Steam client or Steam Store; nothing is downloaded by this app.
export const CURATED = [
  { appid: '1245620', name: 'ELDEN RING', category: 'Top sellers' },
  { appid: '1086940', name: "Baldur's Gate 3", category: 'Top sellers' },
  { appid: '1091500', name: 'Cyberpunk 2077', category: 'Specials' },
  { appid: '2358720', name: 'Black Myth: Wukong', category: 'New & trending' },
  { appid: '553850', name: 'HELLDIVERS 2', category: 'Top sellers' },
  { appid: '1174180', name: 'Red Dead Redemption 2', category: 'Specials' },
  { appid: '1030300', name: 'Hollow Knight: Silksong', category: 'New & trending' },
  { appid: '1903340', name: 'Clair Obscur: Expedition 33', category: 'New & trending' },
  { appid: '2246340', name: 'Monster Hunter Wilds', category: 'New & trending' },
  { appid: '2001120', name: 'Split Fiction', category: 'Top sellers' },
  { appid: '814380', name: 'Sekiro: Shadows Die Twice', category: 'Specials' },
  { appid: '1145350', name: 'Hades II', category: 'New & trending' },
  { appid: '413150', name: 'Stardew Valley', category: 'Specials' },
  { appid: '892970', name: 'Valheim', category: 'Top sellers' },
  { appid: '1966720', name: 'Lethal Company', category: 'Top sellers' },
  { appid: '1623730', name: 'Palworld', category: 'Top sellers' },
  { appid: '1085660', name: 'Destiny 2', category: 'Free to play' },
  { appid: '730', name: 'Counter-Strike 2', category: 'Free to play' },
  { appid: '230410', name: 'Warframe', category: 'Free to play' },
  { appid: '1172470', name: 'Apex Legends', category: 'Free to play' },
];

export const STORE_CATEGORIES = ['All', 'Top sellers', 'New & trending', 'Specials', 'Free to play'];

export const FREE_TO_PLAY = new Set(['1085660', '730', '230410', '1172470', '570', '440', '238960']);
