'use strict';
/**
 * 预加载脚本：只向页面暴露必要的桌面能力，不开放 Node 环境。
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  print: () => ipcRenderer.invoke('app:print'),
  openManual: () => ipcRenderer.invoke('app:open-manual')
});
