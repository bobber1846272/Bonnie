// Dezelfde drie functies als in de Android-app, zie bonnie-cloud.js.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('BonnieApp', {
  print: (html, naam) => ipcRenderer.send('print', String(html), String(naam)),
  save: (naam, base64) => ipcRenderer.send('save', String(naam), String(base64)),
  keepOn: aan => ipcRenderer.send('keepOn', !!aan)
});
