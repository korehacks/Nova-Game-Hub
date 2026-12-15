const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  window: {
    minimize: () => ipcRenderer.send('window:minimize'),
    maximize: () => ipcRenderer.send('window:maximize'),
    fullscreen: () => ipcRenderer.send('window:fullscreen'),
    close: () => ipcRenderer.send('window:close'),
  },
  steam: {
    find: () => ipcRenderer.invoke('steam:find'),
    details: (appids) => ipcRenderer.invoke('steam:details', appids),
    launch: (appid) => ipcRenderer.invoke('steam:launch', appid),
    gameExe: (appid) => ipcRenderer.invoke('steam:gameExe', appid),
    setGameExe: (appid, exePath) => ipcRenderer.invoke('steam:setGameExe', appid, exePath),
    pickGameExe: (appid) => ipcRenderer.invoke('steam:pickGameExe', appid),
    launchSteam: () => ipcRenderer.invoke('steam:launchSteam'),
    install: (appid) => ipcRenderer.invoke('steam:install', appid),
    installStates: () => ipcRenderer.invoke('steam:installStates'),
    store: (appid) => ipcRenderer.invoke('steam:store', appid),
    buy: (appid) => ipcRenderer.invoke('steam:buy', appid),
    web: (appid) => ipcRenderer.invoke('steam:web', appid),
    search: (query) => ipcRenderer.invoke('steam:search', query),
    storeFeatured: () => ipcRenderer.invoke('steam:storeFeatured'),
    storeSearch: (term) => ipcRenderer.invoke('steam:storeSearch', term),
    storeApp: (appid) => ipcRenderer.invoke('steam:storeApp', appid),
  },
});
