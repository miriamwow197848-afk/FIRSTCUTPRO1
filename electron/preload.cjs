const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('firstCutNative', {
  isDesktop: true,
  getFilePath(file) {
    try {
      if (webUtils && typeof webUtils.getPathForFile === 'function') {
        return webUtils.getPathForFile(file) || '';
      }
      return (file && typeof file.path === 'string' ? file.path : '') || '';
    } catch {
      return '';
    }
  },
  getCapabilities() {
    return ipcRenderer.invoke('fcp:get-capabilities');
  },
  startExport(options) {
    return ipcRenderer.invoke('fcp:export-start', options);
  },
  writeExportFrame(jobId, rgbaBytes) {
    return ipcRenderer.invoke('fcp:export-write-frame', jobId, rgbaBytes);
  },
  finishExport(jobId) {
    return ipcRenderer.invoke('fcp:export-finish', jobId);
  },
  cancelExport(jobId) {
    return ipcRenderer.invoke('fcp:export-cancel', jobId);
  },
  revealFile(filePath) {
    return ipcRenderer.invoke('fcp:reveal-file', filePath);
  },
  saveFileAs(sourcePath, defaultName) {
    return ipcRenderer.invoke('fcp:save-file-as', sourcePath, defaultName);
  },
  transcodeProxy(inputPath) {
    return ipcRenderer.invoke('fcp:transcode-proxy', inputPath);
  },
  clearRenderCache() {
    return ipcRenderer.invoke('fcp:clear-cache');
  },
});
