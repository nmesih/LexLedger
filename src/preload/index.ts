import { contextBridge, ipcRenderer } from 'electron'

// Custom APIs for renderer
export const api = {
  // ─── CLIENTS ───
  clients: {
    getAll: () => ipcRenderer.invoke('clients:getAll'),
    getById: (id: number) => ipcRenderer.invoke('clients:getById', id),
    create: (data: unknown) => ipcRenderer.invoke('clients:create', data),
    update: (id: number, data: unknown) => ipcRenderer.invoke('clients:update', id, data),
    delete: (id: number) => ipcRenderer.invoke('clients:delete', id),
    search: (query: string) => ipcRenderer.invoke('clients:search', query)
  },

  // ─── CASES ───
  cases: {
    getAll: () => ipcRenderer.invoke('cases:getAll'),
    getByClientId: (clientId: number) => ipcRenderer.invoke('cases:getByClientId', clientId),
    getById: (id: number) => ipcRenderer.invoke('cases:getById', id),
    create: (data: unknown) => ipcRenderer.invoke('cases:create', data),
    update: (id: number, data: unknown) => ipcRenderer.invoke('cases:update', id, data),
    delete: (id: number) => ipcRenderer.invoke('cases:delete', id)
  },

  // ─── FEES ───
  fees: {
    getAll: () => ipcRenderer.invoke('fees:getAll'),
    getByClientId: (clientId: number) => ipcRenderer.invoke('fees:getByClientId', clientId),
    create: (data: unknown) => ipcRenderer.invoke('fees:create', data),
    update: (id: number, data: unknown) => ipcRenderer.invoke('fees:update', id, data),
    delete: (id: number) => ipcRenderer.invoke('fees:delete', id)
  },

  // ─── FEE PAYMENTS ───
  feePayments: {
    getByFeeId: (feeId: number) => ipcRenderer.invoke('feePayments:getByFeeId', feeId),
    getByClientId: (clientId: number) => ipcRenderer.invoke('feePayments:getByClientId', clientId),
    create: (data: unknown) => ipcRenderer.invoke('feePayments:create', data),
    delete: (id: number) => ipcRenderer.invoke('feePayments:delete', id)
  },

  // ─── FEE INSTALLMENTS ───
  feeInstallments: {
    getByFeeId: (feeId: number) => ipcRenderer.invoke('feeInstallments:getByFeeId', feeId),
    getByClientId: (clientId: number) => ipcRenderer.invoke('feeInstallments:getByClientId', clientId),
    createWithFee: (feeData: unknown, installments: unknown) =>
      ipcRenderer.invoke('feeInstallments:createWithFee', feeData, installments),
    updateWithFee: (feeId: number, feeData: unknown, installments?: unknown) =>
      ipcRenderer.invoke('feeInstallments:updateWithFee', feeId, feeData, installments),
    getOverdue: (today: string) => ipcRenderer.invoke('feeInstallments:getOverdue', today),
    pay: (installmentId: number, paymentData: unknown) =>
      ipcRenderer.invoke('feeInstallments:pay', installmentId, paymentData),
    delete: (id: number) => ipcRenderer.invoke('feeInstallments:delete', id)
  },

  // ─── CLIENT EXPENSES ───
  clientExpenses: {
    getByClientId: (clientId: number) => ipcRenderer.invoke('clientExpenses:getByClientId', clientId),
    create: (data: unknown) => ipcRenderer.invoke('clientExpenses:create', data),
    update: (id: number, data: unknown) => ipcRenderer.invoke('clientExpenses:update', id, data),
    delete: (id: number) => ipcRenderer.invoke('clientExpenses:delete', id)
  },

  // ─── OFFICE EXPENSES ───
  officeExpenses: {
    getAll: () => ipcRenderer.invoke('officeExpenses:getAll'),
    getByMonth: (year: number, month: number) => ipcRenderer.invoke('officeExpenses:getByMonth', year, month),
    create: (data: unknown) => ipcRenderer.invoke('officeExpenses:create', data),
    update: (id: number, data: unknown) => ipcRenderer.invoke('officeExpenses:update', id, data),
    delete: (id: number) => ipcRenderer.invoke('officeExpenses:delete', id)
  },

  // ─── DASHBOARD ───
  dashboard: {
    getMonthlyStats: (year: number, month: number) => ipcRenderer.invoke('dashboard:getMonthlyStats', year, month),
    getLast6MonthsStats: () => ipcRenderer.invoke('dashboard:getLast6MonthsStats'),
    getTotalReceivables: () => ipcRenderer.invoke('dashboard:getTotalReceivables'),
    getRecentActivity: () => ipcRenderer.invoke('dashboard:getRecentActivity')
  },

  // ─── REPORTS ───
  reports: {
    getYearlyStats: (year: number) => ipcRenderer.invoke('reports:getYearlyStats', year),
    getClientFinancialSummary: (clientId: number) => ipcRenderer.invoke('reports:getClientFinancialSummary', clientId),
    getPdfFonts: () => ipcRenderer.invoke('reports:getPdfFonts')
  },

  // ─── AUTH & SECURITY ───
  auth: {
    isPinSet: () => ipcRenderer.invoke('auth:isPinSet'),
    isLocked: () => ipcRenderer.invoke('auth:isLocked'),
    verifyPin: (pin: string) => ipcRenderer.invoke('auth:verifyPin', pin),
    setPin: (currentPin: string | null, newPin: string) =>
      ipcRenderer.invoke('auth:setPin', currentPin, newPin),
    removePin: (currentPin: string) => ipcRenderer.invoke('auth:removePin', currentPin),
    lock: () => ipcRenderer.invoke('auth:lock'),
    getSettings: () => ipcRenderer.invoke('auth:getSettings'),
    updateSettings: (settings: { autoLockMinutes?: number; encryptBackups?: boolean }) =>
      ipcRenderer.invoke('auth:updateSettings', settings),
    setBackupPassphrase: (passphrase: string) =>
      ipcRenderer.invoke('auth:setBackupPassphrase', passphrase),
    // Fired when the main process locks the session (OS screen lock, sleep)
    onLocked: (callback: () => void): (() => void) => {
      const listener = (): void => callback()
      ipcRenderer.on('auth:locked', listener)
      return () => ipcRenderer.removeListener('auth:locked', listener)
    }
  },

  // ─── APP ───
  app: {
    getVersion: () => ipcRenderer.invoke('app:getVersion')
  },

  // ─── SETTINGS ───
  settings: {
    get: (key?: string) => ipcRenderer.invoke('settings:get', key),
    set: (key: string, value: string) => ipcRenderer.invoke('settings:set', key, value)
  },

  // ─── BACKUP ───
  backup: {
    perform: () => ipcRenderer.invoke('backup:perform'),
    selectDirectory: () => ipcRenderer.invoke('backup:selectDirectory'),
    getList: () => ipcRenderer.invoke('backup:getList'),
    getDir: () => ipcRenderer.invoke('backup:getDir'),
    selectFileForRestore: () => ipcRenderer.invoke('backup:selectFileForRestore'),
    restore: (sourcePath: string, passphrase?: string) =>
      ipcRenderer.invoke('backup:restore', sourcePath, passphrase)
  },

  // ─── NOTES ───
  notes: {
    getByClientId: (clientId: number) => ipcRenderer.invoke('notes:getByClientId', clientId),
    save: (clientId: number, content: string) => ipcRenderer.invoke('notes:save', clientId, content)
  },

  // ─── CALENDAR ───
  calendar: {
    getAll: () => ipcRenderer.invoke('calendar:getAll'),
    getByRange: (start: string, end: string) => ipcRenderer.invoke('calendar:getByRange', start, end),
    create: (data: unknown) => ipcRenderer.invoke('calendar:create', data),
    update: (id: number, data: unknown) => ipcRenderer.invoke('calendar:update', id, data),
    delete: (id: number) => ipcRenderer.invoke('calendar:delete', id),
    deduplicate: () => ipcRenderer.invoke('calendar:deduplicate'),
    selectAndImportIcs: () => ipcRenderer.invoke('calendar:selectAndImportIcs'),
    importIcsContent: (content: string) => ipcRenderer.invoke('calendar:importIcsContent', content)
  }
}

// Use `contextBridge` to safely expose APIs to renderer
if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld('api', api)
  } catch (error) {
    console.error('Failed to expose api via contextBridge:', error)
  }
} else {
  // @ts-ignore (define in dts)
  window.api = api
}
