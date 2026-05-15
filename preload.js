const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electron', {
  navigation: {
    navigateTo: (pageName) => ipcRenderer.send('navigate', pageName)
  },
  dialog: {
    showOpenDialog: (options) => ipcRenderer.invoke('dialog:showOpenDialog', options),
    showSaveDialog: (options) => ipcRenderer.invoke('dialog:showSaveDialog', options)
  },
  files: {
    saveUpload: (fileInfo) => ipcRenderer.invoke('file:saveUpload', fileInfo),
    getUploads: () => ipcRenderer.invoke('file:getUploads'),
    downloadUpload: (path, name) => ipcRenderer.invoke('file:downloadUpload', path, name)
  }
});