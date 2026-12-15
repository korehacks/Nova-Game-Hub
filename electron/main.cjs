const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { execFile, spawn } = require('node:child_process');

const isDev = process.argv.includes('--dev');
const CACHE_TTL = 7 * 24 * 60 * 60 * 1000;

// Steam library tools, runtimes, and redistributables are not games.
const NON_GAME = /steamworks common redistributables|steam linux runtime|steamvr|steam streaming|steam audio|steamworks sdk|dedicated server|soundtrack|steam client|steam link|proton/i;

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#090c13',
    title: 'Nova Game Hub',
    frame: false,
    show: false,
    fullscreen: true,
    fullscreenable: true,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.setFullScreen(true);
    mainWindow.show();
    setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.setFullScreen(true);
    }, 120);
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173').catch(() => {
      mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
    });
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.webContents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
    if (!isMainFrame) return;
    console.error(`Failed to load ${url}: ${description} (${code})`);
    if (isDev) {
      mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
    }
  });
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.on('window:minimize', () => mainWindow?.minimize());
ipcMain.on('window:maximize', () => {
  if (!mainWindow) return;
  if (mainWindow.isMaximized()) mainWindow.unrestore();
  else mainWindow.maximize();
});
ipcMain.on('window:close', () => mainWindow?.close());
ipcMain.on('window:fullscreen', () => {
  if (!mainWindow) return;
  mainWindow.setFullScreen(!mainWindow.isFullScreen());
});

function findSteamPath() {
  const candidates = [];
  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files (x86)\\Steam',
      'C:\\Program Files\\Steam',
      path.join(os.homedir(), 'AppData', 'Local', 'Steam'),
    );
  } else if (process.platform === 'darwin') {
    candidates.push(path.join(os.homedir(), 'Library', 'Application Support', 'Steam'));
  } else {
    candidates.push(
      path.join(os.homedir(), '.steam', 'steam'),
      path.join(os.homedir(), '.local', 'share', 'Steam'),
    );
  }

  return candidates.find(
    (candidate) =>
      fs.existsSync(path.join(candidate, 'steam.exe')) || fs.existsSync(path.join(candidate, 'steam')),
  );
}

function steamLibraryFolders(steamPath) {
  const folders = [steamPath];
  const libraryFoldersFile = path.join(steamPath, 'steamapps', 'libraryfolders.vdf');
  if (fs.existsSync(libraryFoldersFile)) {
    const vdf = fs.readFileSync(libraryFoldersFile, 'utf8');
    for (const match of vdf.matchAll(/"path"\s+"([^"]+)"/g)) {
      const folder = match[1].replace(/\\\\/g, '\\');
      if (fs.existsSync(folder)) folders.push(folder);
    }
  }
  return [...new Set(folders)];
}

function appConfigFile() {
  return path.join(app.getPath('userData'), 'nova.json');
}

function loadAppConfig() {
  try {
    return JSON.parse(fs.readFileSync(appConfigFile(), 'utf8'));
  } catch {
    return {};
  }
}

function saveAppConfig(config) {
  try {
    fs.mkdirSync(path.dirname(appConfigFile()), { recursive: true });
    fs.writeFileSync(appConfigFile(), JSON.stringify(config, null, 2));

  } catch {
    // A read-only profile folder should not break launching.
  }
}

function steamInstallDir(steamPath, appid) {
  const game = readInstalledGames(steamPath).get(String(appid));
  if (!game) return null;
  return {
    dir: path.join(game.libraryFolder, 'steamapps', 'common', game.installDir),
    name: game.name,
  };
}

const EXE_BLOCK = /(unins|setup|install|redist|dxsetup|vcredist|dotnet|crash|handler|uploader|report|eac|easyanticheat|battleye|anticheat|repair|update|patcher)/i;

function scoreExecutable(file, depth, gameName, rootName) {
  const base = path.basename(file, '.exe').toLowerCase();
  if (EXE_BLOCK.test(base)) return -1;
  let score = 0;
  const norm = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
  const game = norm(gameName);
  const root = norm(rootName);
  const exe = norm(base);
  if (exe && game.includes(exe)) score += 260;
  if (exe && root.includes(exe)) score += 220;
  if (exe.includes(game) || (game.length > 4 && game.includes(exe))) score += 120;
  if (/launcher$/.test(base)) score -= 60;
  const size = (() => {
    try {
      return fs.statSync(file).size;
    } catch {
      return 0;
    }
  })();
  score += Math.min(size / (1024 * 1024), 400);
  score -= depth * 20;
  return score;
}

// Steam manifests know where a game lives, not which binary starts it. Pick the
// most likely entry point without touching Steam itself.
function findGameExecutable(dir, gameName) {
  if (!dir || !fs.existsSync(dir)) return null;
  const skip = /(redist|redistributable|support|directx|dotnet|easyanticheat|eac|battleye|crash|tools|sdk|extras)/i;
  let best = null;
  let bestScore = -Infinity;
  const walk = (current, depth) => {
    if (depth > 4) return;
    let entries = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (!skip.test(entry.name)) walk(full, depth + 1);
      } else if (/\.exe$/i.test(entry.name)) {
        const score = scoreExecutable(full, depth, gameName, path.basename(dir));
        if (score > bestScore) {
          best = full;
          bestScore = score;
        }
      }
    }
  };
  walk(dir, 0);
  return best;
}

function readSteamProfile(steamPath) {
  const profile = { steamId: null, accountName: null, personaName: null, avatar: null };
  if (!steamPath) return profile;

  const usersFile = path.join(steamPath, 'config', 'loginusers.vdf');
  if (fs.existsSync(usersFile)) {
    try {
      const text = fs.readFileSync(usersFile, 'utf8');
      const blocks = [...text.matchAll(/"(\d{17})"\s*\{([\s\S]*?)\n\t\}/g)];
      const parsed = blocks.map(([, steamId, body]) => ({
        steamId,
        accountName: body.match(/"AccountName"\s+"([^"]*)"/)?.[1] || null,
        personaName: body.match(/"PersonaName"\s+"([^"]*)"/)?.[1] || null,
        recent: /"MostRecent"\s+"1"/.test(body),
      }));
      const chosen = parsed.find((item) => item.recent) || parsed[0];
      if (chosen) Object.assign(profile, chosen);
    } catch {
      // Fall back to the avatar cache below.
    }
  }

  if (profile.steamId) {
    const cacheDir = path.join(steamPath, 'config', 'avatarcache');
    for (const name of [`${profile.steamId}.png`, `${profile.steamId}.jpg`, `${profile.steamId}_full.jpg`]) {
      const file = path.join(cacheDir, name);
      if (!fs.existsSync(file)) continue;
      try {
        const mime = name.endsWith('.png') ? 'image/png' : 'image/jpeg';
        profile.avatar = `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
        break;
      } catch {
        // Ignore unreadable avatar files.
      }
    }
  }

  return profile;
}

function readInstalledGames(steamPath) {
  const games = new Map();

  for (const folder of steamLibraryFolders(steamPath)) {
    const appsDir = path.join(folder, 'steamapps');
    if (!fs.existsSync(appsDir)) continue;

    for (const file of fs.readdirSync(appsDir)) {
      if (!file.startsWith('appmanifest_') || !file.endsWith('.acf')) continue;
      try {
        const content = fs.readFileSync(path.join(appsDir, file), 'utf8');
        const appid = content.match(/"appid"\s+"(\d+)"/)?.[1];
        const name = content.match(/"name"\s+"([^"]+)"/)?.[1];
        const installDir = content.match(/"installdir"\s+"([^"]+)"/)?.[1];
        if (!appid || !name || NON_GAME.test(name)) continue;
        const stateFlags = Number(content.match(/"StateFlags"\s+"(\d+)"/)?.[1] || 4);
        games.set(appid, {
          appid,
          name,
          installDir: installDir || name,
          libraryFolder: folder,
          // A manifest can exist before the content is complete (queued or
          // downloading). Only a fully installed flag counts as installed.
          installed: (stateFlags & 4) === 4,
          owned: true,
          stateFlags,
          bytesDownloaded: Number(content.match(/"BytesDownloaded"\s+"(\d+)"/)?.[1] || 0),
          bytesToDownload: Number(content.match(/"BytesToDownload"\s+"(\d+)"/)?.[1] || 0),
        });
      } catch {
        // Ignore unreadable manifests.
      }
    }
  }

  return games;
}

// Live download/update progress straight from Steam's own app manifests.
function readInstallStates(steamPath) {
  const states = [];

  for (const folder of steamLibraryFolders(steamPath)) {
    const appsDir = path.join(folder, 'steamapps');
    if (!fs.existsSync(appsDir)) continue;

    for (const file of fs.readdirSync(appsDir)) {
      if (!file.startsWith('appmanifest_') || !file.endsWith('.acf')) continue;
      try {
        const content = fs.readFileSync(path.join(appsDir, file), 'utf8');
        const appid = content.match(/"appid"\s+"(\d+)"/)?.[1];
        const name = content.match(/"name"\s+"([^"]+)"/)?.[1];
        if (!appid || !name || NON_GAME.test(name)) continue;

        const stateFlags = Number(content.match(/"StateFlags"\s+"(\d+)"/)?.[1] || 0);
        const bytesDownloaded = Number(content.match(/"BytesDownloaded"\s+"(\d+)"/)?.[1] || 0);
        const bytesToDownload = Number(content.match(/"BytesToDownload"\s+"(\d+)"/)?.[1] || 0);
        const fullyInstalled = (stateFlags & 4) === 4;
        const updating = (stateFlags & (2 | 256 | 512 | 1024)) !== 0;
        const progress = bytesToDownload > 0 ? Math.min(1, bytesDownloaded / bytesToDownload) : fullyInstalled ? 1 : 0;

        states.push({
          appid,
          name,
          stateFlags,
          installed: fullyInstalled,
          updating,
          bytesDownloaded,
          bytesToDownload,
          progress,
          libraryFolder: folder,
        });
      } catch {
        // Ignore unreadable manifests.
      }
    }
  }

  states.sort((a, b) => a.name.localeCompare(b.name));
  return states;
}

// Steam keeps a local cache of owned games in userdata/<id>/config/librarycache.
// This includes games that are not currently installed.
function readOwnedAppIds(steamPath) {
  const ids = new Set();
  const userdata = path.join(steamPath, 'userdata');
  if (!fs.existsSync(userdata)) return ids;

  for (const profile of fs.readdirSync(userdata)) {
    const cacheDir = path.join(userdata, profile, 'config', 'librarycache');
    if (!fs.existsSync(cacheDir)) continue;
    for (const file of fs.readdirSync(cacheDir)) {
      if (!/^\d+\.json$/.test(file)) continue;
      const appid = file.replace('.json', '');
      if (appid !== '0') ids.add(appid);
    }
  }

  return ids;
}

function cacheFile() {
  return path.join(app.getPath('userData'), 'steam-appdetails-cache.json');
}

function loadDetailsCache() {
  try {
    const parsed = JSON.parse(fs.readFileSync(cacheFile(), 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveDetailsCache(cache) {
  try {
    fs.mkdirSync(path.dirname(cacheFile()), { recursive: true });
    fs.writeFileSync(cacheFile(), JSON.stringify(cache));
  } catch {
    // Cache is best-effort.
  }
}

async function fetchAppDetails(appid, cache) {
  const cached = cache[appid];
  if (cached && cached.fetchedAt && Date.now() - cached.fetchedAt < CACHE_TTL) {
    return cached.data;
  }

  try {
    const url = `https://store.steampowered.com/api/appdetails?appids=${appid}&l=english&cc=US`;
    const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!response.ok) return cached?.data ?? null;
    const json = await response.json();
    const entry = json?.[appid];
    if (!entry?.success || !entry.data) {
      cache[appid] = { fetchedAt: Date.now(), data: null };
      return null;
    }
    cache[appid] = { fetchedAt: Date.now(), data: entry.data };
    return entry.data;
  } catch {
    return cached?.data ?? null;
  }
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;

  async function run() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await worker(items[index], index);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

function summarizeDetails(appid, data) {
  if (!data) return null;
  return {
    appid: String(appid),
    type: data.type || 'game',
    name: data.name || null,
    isFree: Boolean(data.is_free),
    shortDescription: data.short_description || '',
    headerImage: data.header_image || null,
    capsuleImage: data.capsule_imagev5 || data.capsule_image || null,
    heroImage: data.background_raw || data.background || null,
    genres: Array.isArray(data.genres) ? data.genres.map((genre) => genre.description) : [],
    developers: Array.isArray(data.developers) ? data.developers.slice(0, 2) : [],
    releaseDate: data.release_date?.date || null,
  };
}

ipcMain.handle('steam:find', async () => {
  const steamPath = findSteamPath();
  if (!steamPath) return { found: false, path: null, library: [] };

  const installed = readInstalledGames(steamPath);
  const ownedIds = readOwnedAppIds(steamPath);
  const cache = loadDetailsCache();
  const library = [];

  for (const appid of new Set([...installed.keys(), ...ownedIds])) {
    const installedGame = installed.get(appid);
    const cached = cache[appid]?.data;
    const details = cached ? summarizeDetails(appid, cached) : null;

    if (!installedGame && !details) {
      // Unknown owned title: keep it and resolve the name in the details phase.
      if (ownedIds.has(appid)) {
        library.push({
          appid,
          name: `Steam App ${appid}`,
          installed: false,
          owned: true,
          pending: true,
        });
      }
      continue;
    }

    if (!installedGame && details?.type && !['game', 'demo'].includes(details.type)) continue;

    const name = installedGame?.name || details?.name;
    if (!name || NON_GAME.test(name)) continue;

    const fullyInstalled = Boolean(installedGame?.installed);
    const bytesToDownload = installedGame?.bytesToDownload || 0;
    const bytesDownloaded = installedGame?.bytesDownloaded || 0;

    library.push({
      appid,
      name,
      installed: fullyInstalled,
      downloading: Boolean(installedGame) && !fullyInstalled,
      progress: bytesToDownload > 0 ? Math.min(1, bytesDownloaded / bytesToDownload) : 0,
      bytesDownloaded,
      bytesToDownload,
      owned: true,
      pending: Boolean(installedGame) && !details,
      installDir: installedGame?.installDir,
      libraryFolder: installedGame?.libraryFolder,
      ...(details || {}),
    });
  }

  library.sort((a, b) => a.name.localeCompare(b.name));
  return { found: true, path: steamPath, library, profile: readSteamProfile(steamPath) };
});

ipcMain.handle('steam:details', async (_event, appids) => {
  if (!Array.isArray(appids) || !appids.length) return {};
  const cache = loadDetailsCache();

  const entries = await mapLimit(appids.map(String), 6, async (appid) => {
    const data = await fetchAppDetails(appid, cache);
    return [appid, summarizeDetails(appid, data)];
  });

  saveDetailsCache(cache);
  return Object.fromEntries(entries.filter(([, value]) => value));
});

ipcMain.handle('steam:launch', async (_event, appid) => {
  if (!appid) return { ok: false, error: 'Missing app id' };
  const steamPath = findSteamPath();
  if (!steamPath) return { ok: false, error: 'Steam is not installed.' };

  const id = String(appid);
  const config = loadAppConfig();
  const custom = config.exes?.[id];
  let exe = custom && fs.existsSync(custom) ? custom : null;
  const install = steamInstallDir(steamPath, id);
  if (!exe && install) exe = findGameExecutable(install.dir, install.name);

  if (exe) {
    try {
      const child = spawn(exe, [], {
        cwd: path.dirname(exe),
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });
      child.unref();
      return { ok: true, direct: true, exe };
    } catch {
      // Fall back to Steam's own launcher below.
    }
  }

  const error = await shell.openExternal(`steam://rungameid/${id}`);
  return { ok: !error, error, direct: false };
});

ipcMain.handle('steam:gameExe', async (_event, appid) => {
  const steamPath = findSteamPath();
  if (!steamPath || !appid) return { exe: null, custom: false };
  const id = String(appid);
  const config = loadAppConfig();
  const custom = config.exes?.[id] || null;
  const install = steamInstallDir(steamPath, id);
  const detected = install ? findGameExecutable(install.dir, install.name) : null;
  return {
    exe: custom && fs.existsSync(custom) ? custom : detected,
    detected,
    custom: Boolean(custom),
    installDir: install?.dir || null,
  };
});

ipcMain.handle('steam:setGameExe', async (_event, appid, exePath) => {
  if (!appid) return { ok: false, error: 'Missing app id' };
  const config = loadAppConfig();
  config.exes = config.exes || {};
  if (exePath) {
    if (!fs.existsSync(exePath)) return { ok: false, error: 'That file does not exist.' };
    config.exes[String(appid)] = exePath;
  } else {
    delete config.exes[String(appid)];
  }
  saveAppConfig(config);
  return { ok: true };
});

ipcMain.handle('steam:pickGameExe', async (_event, appid) => {
  if (!appid) return { ok: false, error: 'Missing app id' };
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Choose the game executable',
    properties: ['openFile'],
    filters: [{ name: 'Applications', extensions: ['exe'] }],
  });
  if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
  return { ok: true, path: result.filePaths[0] };
});

ipcMain.handle('steam:launchSteam', async () => {
  const steamPath = findSteamPath();
  if (!steamPath) return { ok: false, error: 'Steam is not installed.' };
  try {
    const exe = path.join(steamPath, process.platform === 'win32' ? 'steam.exe' : 'steam');
    const child = spawn(exe, [], { detached: true, stdio: 'ignore', windowsHide: false });
    child.unref();
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

/* Install through Steam's own background queue, without bringing up the
   Steam window. The running client exposes an undocumented console channel:
   `steam.exe +app_install <appid>`. The forwarder process exits in a few
   milliseconds and the client downloads in the background. If Steam is not
   running, start it in tray mode and repeat the command once the client is up. */
function steamExecutable() {
  const steamPath = findSteamPath();
  if (!steamPath) return null;
  return path.join(steamPath, process.platform === 'win32' ? 'steam.exe' : 'steam');
}

function isSteamRunning() {
  if (process.platform !== 'win32') return Promise.resolve(false);
  return new Promise((resolve) => {
    execFile(
      'tasklist',
      ['/FI', 'IMAGENAME eq steam.exe', '/FO', 'CSV', '/NH'],
      { windowsHide: true, timeout: 5000 },
      (error, stdout) => resolve(!error && /"steam\.exe"/i.test(stdout)),
    );
  });
}

function sendSteamInstall(appid) {
  const exe = steamExecutable();
  if (!exe) return Promise.resolve({ ok: false, error: 'Steam is not installed.' });
  return new Promise((resolve) => {
    execFile(
      exe,
      ['+app_install', String(appid)],
      { windowsHide: true, timeout: 12000 },
      (error) => resolve({ ok: !error, error: error?.message }),
    );
  });
}

function hasManifest(appid) {
  const steamPath = findSteamPath();
  if (!steamPath) return false;
  return steamLibraryFolders(steamPath).some((folder) =>
    fs.existsSync(path.join(folder, 'steamapps', `appmanifest_${appid}.acf`)),
  );
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Starting Steam with -silent keeps its window out of the way; the client still
// takes a few seconds to boot and connect before the console channel answers.
async function waitForSteam(timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isSteamRunning()) return true;
    await sleep(900);
  }
  return false;
}

async function retryInstallInBackground(appid) {
  // Keeps nudging Steam until the manifest for this app shows up, so a client
  // that was still booting does not lose the request.
  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (hasManifest(appid)) return;
    await sleep(9000);
    if (hasManifest(appid)) return;
    await sendSteamInstall(appid);
  }
}

ipcMain.handle('steam:install', async (_event, appid) => {
  if (!appid) return { ok: false, error: 'Missing app id' };
  const exe = steamExecutable();
  if (!exe) return { ok: false, error: 'Steam is not installed.' };

  const id = String(appid);
  if (hasManifest(id)) return { ok: true, mode: 'background', alreadyQueued: true };

  let startedSteam = false;
  if (!(await isSteamRunning())) {
    try {
      const child = spawn(exe, ['-silent'], {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      child.unref();
      startedSteam = true;
    } catch (error) {
      return { ok: false, error: error.message };
    }
    if (!(await waitForSteam())) {
      return { ok: false, error: 'Steam did not start in the background.' };
    }
  }

  const result = await sendSteamInstall(id);
  if (!result.ok) return { ...result, mode: 'background', startedSteam };

  retryInstallInBackground(id).catch(() => {});
  return { ok: true, mode: 'background', startedSteam };
});

ipcMain.handle('steam:store', async (_event, appid) => {
  const url = appid
    ? `https://store.steampowered.com/app/${appid}/`
    : 'https://store.steampowered.com/';
  const error = await shell.openExternal(url);
  return { ok: !error, error };
});

ipcMain.handle('steam:search', async (_event, query) => {
  const url = query
    ? `https://store.steampowered.com/search/?term=${encodeURIComponent(query)}`
    : 'https://store.steampowered.com/';
  const error = await shell.openExternal(url);
  return { ok: !error, error };
});

/* ────────────────────────────────────────────────────────────────
   Native in-app Steam Store data (browse, search, details)
   ──────────────────────────────────────────────────────────────── */

const storeMemoryCache = new Map();

async function fetchStoreJson(url, ttl = 10 * 60 * 1000) {
  const hit = storeMemoryCache.get(url);
  if (hit && Date.now() - hit.at < ttl) return hit.data;

  const response = await fetch(url, {
    signal: AbortSignal.timeout(9000),
    headers: {
      'Accept-Language': 'en-US,en;q=0.9',
      'User-Agent': 'NovaGameHub/1.0 (Steam Store browser)',
    },
  });
  if (!response.ok) throw new Error(`Steam Store returned ${response.status}`);
  const data = await response.json();
  storeMemoryCache.set(url, { at: Date.now(), data });
  return data;
}

function normalizeStoreItem(item) {
  if (!item) return null;
  const appid = String(item.id ?? item.appid ?? '');
  if (!appid || appid === 'undefined' || appid === 'null') return null;

  const name = item.name || '';
  // Steam's top-seller feed includes hardware; this is a game launcher.
  if (/steam deck|steam frame|steam machine|steam controller|valve index|steam link|steamvr|htc vive|meta quest|oculus/i.test(name)) {
    return null;
  }

  const price = item.price && typeof item.price === 'object' ? item.price : null;
  const type = item.type || 'game';
  if (['advertising', 'hardware'].includes(type)) return null;

  return {
    appid,
    name: item.name || null,
    type,
    headerImage: item.header_image || item.large_capsule_image || item.small_capsule_image || null,
    capsuleImage: item.large_capsule_image || item.header_image || null,
    tinyImage: item.tiny_image || item.small_capsule_image || null,
    price: item.final_price ?? price?.final ?? null,
    originalPrice: item.original_price ?? price?.initial ?? null,
    discount: item.discount_percent ?? price?.discount_percent ?? 0,
    currency: item.currency || price?.currency || 'USD',
    metascore: item.metascore || null,
    platforms: item.platforms || {
      windows: Boolean(item.windows_available),
      mac: Boolean(item.mac_available),
      linux: Boolean(item.linux_available),
    },
  };
}

ipcMain.handle('steam:storeFeatured', async () => {
  const data = await fetchStoreJson(
    'https://store.steampowered.com/api/featuredcategories?l=english&cc=US',
  );

  const pick = (key) =>
    (data?.[key]?.items || [])
      .map(normalizeStoreItem)
      .filter(Boolean)
      .slice(0, 22);

  return {
    specials: pick('specials'),
    topSellers: pick('top_sellers'),
    newReleases: pick('new_releases'),
    comingSoon: pick('coming_soon'),
  };
});

ipcMain.handle('steam:storeSearch', async (_event, term) => {
  const query = String(term || '').trim();
  if (!query) return { items: [], total: 0 };

  const data = await fetchStoreJson(
    `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(query)}&l=english&cc=US`,
    5 * 60 * 1000,
  );

  return {
    total: Number(data?.total || 0),
    items: (data?.items || []).map(normalizeStoreItem).filter(Boolean).slice(0, 48),
  };
});

ipcMain.handle('steam:storeApp', async (_event, appid) => {
  if (!appid) return null;
  const cache = loadDetailsCache();
  const data = await fetchAppDetails(String(appid), cache);
  saveDetailsCache(cache);
  if (!data) return null;

  const price = data.price_overview;

  return {
    ...summarizeDetails(appid, data),
    about: data.about_the_game || data.detailed_description || '',
    description: data.detailed_description || data.short_description || '',
    screenshots: (data.screenshots || []).slice(0, 10).map((shot) => ({
      thumb: shot.path_thumbnail,
      full: shot.path_full,
    })),
    movies: (data.movies || []).slice(0, 2).map((movie) => ({
      thumb: movie.thumbnail,
      webm: movie.webm?.max || movie.webm?.['480'] || null,
      mp4: movie.mp4?.max || movie.mp4?.['480'] || null,
    })),
    price: price?.final ?? null,
    originalPrice: price?.initial ?? null,
    discount: price?.discount_percent ?? 0,
    priceFormatted: price?.final_formatted || null,
    currency: price?.currency || 'USD',
    platforms: data.platforms || {},
    categories: (data.categories || []).map((category) => category.description),
    publishers: data.publishers || [],
    website: data.website || null,
    metacritic: data.metacritic?.score || null,
    recommendations: data.recommendations?.total || null,
    background: data.background_raw || data.background || null,
    isFree: Boolean(data.is_free),
    comingSoon: Boolean(data.release_date?.coming_soon),
    released: data.release_date?.date || null,
  };
});

ipcMain.handle('steam:installStates', async () => {
  const steamPath = findSteamPath();
  if (!steamPath) return [];
  return readInstallStates(steamPath);
});

// Buying is the only action that leaves Nova: it opens the Steam client's
// purchase page. Everything else (browsing, about, install, play) stays in-app.
ipcMain.handle('steam:buy', async (_event, appid) => {
  const url = appid ? `steam://store/${appid}` : 'steam://store';
  const error = await shell.openExternal(url);
  return { ok: !error, error };
});

ipcMain.handle('steam:web', async (_event, appid) => {
  const url = appid
    ? `https://store.steampowered.com/app/${appid}/`
    : 'https://store.steampowered.com/';
  const error = await shell.openExternal(url);
  return { ok: !error, error };
});
