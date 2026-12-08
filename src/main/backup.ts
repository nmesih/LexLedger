import { join } from 'path'
import os from 'os'
import fs from 'fs'
import { Database } from './database'
import type { AuthManager } from './auth'
import { parseBackupTimestamp, selectBackupsToDelete } from './retention'

const PRE_RESTORE_PREFIX = 'lexledger_pre_restore_'
const MAX_PRE_RESTORE_SNAPSHOTS = 5

export interface BackupItem {
  filename: string
  path: string
  size: number
  createdAt: string
  timestamp: string
  isEncrypted?: boolean
}

export interface BackupResult {
  success: boolean
  path?: string
  filename?: string
  timestamp?: string
  googleDriveCopied?: boolean
  isEncrypted?: boolean
  error?: string
}

export class BackupManager {
  private db: Database
  private userDataPath: string
  private authManager?: AuthManager
  public readonly backupDir: string

  constructor(
    db: Database,
    userDataPath: string,
    authManager?: AuthManager,
    backupDirOverride?: string
  ) {
    this.db = db
    this.userDataPath = userDataPath
    this.authManager = authManager
    this.backupDir = backupDirOverride || join(os.homedir(), 'Documents', 'LexLedger', 'backups')
    this.ensureDir(this.backupDir)
  }

  public setAuthManager(authManager: AuthManager): void {
    this.authManager = authManager
  }

  private ensureDir(dirPath: string): void {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true })
    }
  }

  public async performBackup(customDir?: string): Promise<BackupResult> {
    try {
      this.ensureDir(this.backupDir)

      const sourceDbPath = this.db.dbPath || join(this.userDataPath, 'lexledger.db')
      if (!fs.existsSync(sourceDbPath)) {
        return { success: false, error: 'Veritabanı dosyası bulunamadı.' }
      }

      const now = new Date()
      const pad = (n: number): string => String(n).padStart(2, '0')
      const datePart = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
      const timePart = `${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`
      const timestamp = `${datePart}_${timePart}`
      let backupFileName = `lexledger_backup_${timestamp}.db`
      let backupFilePath = join(this.backupDir, backupFileName)

      // Online snapshot. Backups are always written as plain SQLite (decrypted from the
      // at-rest key if needed) so they stay restorable on any machine; use the recovery
      // passphrase option to encrypt them.
      try {
        await this.db.exportPlainCopy(backupFilePath)
      } catch (err) {
        // A raw file copy would be encrypted with the machine-bound key: never fall back to it.
        if (this.db.isEncrypted) throw err
        fs.copyFileSync(sourceDbPath, backupFilePath)
      }

      const shouldEncrypt = Boolean(
        this.authManager?.getSettings().encryptBackups ||
        this.db.getSetting('app_encrypt_backups') === 'true'
      )

      let isEncrypted = false
      if (shouldEncrypt && this.authManager) {
        if (!this.authManager.hasBackupPassphrase()) {
          try {
            fs.unlinkSync(backupFilePath)
          } catch {}
          return {
            success: false,
            error: 'Şifreli yedekleme etkin ancak yedek kurtarma parolası tanımlanmamış.'
          }
        }
        const encFilePath = `${backupFilePath}.enc`
        const encSuccess = await this.authManager.encryptFile(backupFilePath, encFilePath)
        if (!encSuccess) {
          try {
            fs.unlinkSync(backupFilePath)
          } catch {}
          return { success: false, error: 'Yedek dosyası şifrelenemedi.' }
        }
        try {
          fs.unlinkSync(backupFilePath)
        } catch {}
        backupFilePath = encFilePath
        backupFileName = `${backupFileName}.enc`
        isEncrypted = true
      }

      // Check if Google Drive path or secondary backup folder is set in settings or passed
      let googleDriveCopied = false
      const settings = this.db.getSettings()
      const googleDrivePath =
        customDir ||
        settings['google_drive_path'] ||
        settings['backup_path'] ||
        settings['googleDrivePath']

      if (googleDrivePath && fs.existsSync(googleDrivePath)) {
        try {
          const gdriveDest = join(googleDrivePath, backupFileName)
          fs.copyFileSync(backupFilePath, gdriveDest)
          // Also save a latest copy for convenience
          const latestName = isEncrypted ? 'lexledger_guncel.db.enc' : 'lexledger_guncel.db'
          const latestDest = join(googleDrivePath, latestName)
          fs.copyFileSync(backupFilePath, latestDest)
          googleDriveCopied = true
          this.cleanOldBackups(googleDrivePath)
        } catch (err) {
          console.error('Google Drive backup error:', err)
        }
      }

      // Tiered retention: hourly / daily / monthly restore points
      this.cleanOldBackups(this.backupDir)

      return {
        success: true,
        path: backupFilePath,
        filename: backupFileName,
        timestamp: `${datePart} ${timePart.replace(/-/g, ':')}`,
        googleDriveCopied,
        isEncrypted
      }
    } catch (error) {
      console.error('Perform backup failed:', error)
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error)
      }
    }
  }

  public getBackupList(): (BackupItem & { date: string })[] {
    try {
      if (!fs.existsSync(this.backupDir)) {
        return []
      }

      const files = fs.readdirSync(this.backupDir)
      const backups = files
        .filter(
          (file) =>
            file.startsWith('lexledger_backup_') &&
            (file.endsWith('.db') || file.endsWith('.db.enc'))
        )
        .map((file) => {
          const fullPath = join(this.backupDir, file)
          const stat = fs.statSync(fullPath)
          const match = file.match(
            /lexledger_backup_(\d{4}-\d{2}-\d{2})_(\d{2}-\d{2}-\d{2})\.db(?:\.enc)?/
          )
          const timestampStr = match
            ? `${match[1]} ${match[2].replace(/-/g, ':')}`
            : stat.mtime.toISOString().replace('T', ' ').slice(0, 19)

          return {
            filename: file,
            path: fullPath,
            size: stat.size,
            date: stat.mtime.toISOString(),
            createdAt: stat.mtime.toISOString(),
            timestamp: timestampStr,
            isEncrypted: file.endsWith('.enc')
          }
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

      return backups
    } catch (error) {
      console.error('Failed to get backup list:', error)
      return []
    }
  }

  public async restoreBackup(
    sourceFilePath: string,
    passphrase?: string
  ): Promise<{ success: boolean; error?: string; requiresRelaunch?: boolean }> {
    const targetDbPath = this.db.dbPath || join(this.userDataPath, 'lexledger.db')
    const tempRestorePath = `${targetDbPath}.restore.tmp`

    try {
      if (!sourceFilePath || !fs.existsSync(sourceFilePath)) {
        return { success: false, error: 'Seçilen yedek dosyası bulunamadı.' }
      }

      if (sourceFilePath.endsWith('.enc')) {
        if (!this.authManager) {
          return { success: false, error: 'Şifre çözme yöneticisi hazır değil.' }
        }
        const decRes = await this.authManager.decryptFileWithResult(
          sourceFilePath,
          tempRestorePath,
          passphrase
        )
        if (!decRes.success) {
          if (fs.existsSync(tempRestorePath)) {
            try { fs.unlinkSync(tempRestorePath) } catch {}
          }
          return { success: false, error: decRes.error || 'Şifreli yedek çözülemedi.' }
        }
      } else {
        fs.copyFileSync(sourceFilePath, tempRestorePath)
      }

      // Validate SQLite header ("SQLite format 3\0")
      const fd = fs.openSync(tempRestorePath, 'r')
      const header = Buffer.alloc(16)
      fs.readSync(fd, header, 0, 16, 0)
      fs.closeSync(fd)
      if (!header.equals(Buffer.from('SQLite format 3\0', 'utf-8'))) {
        try { fs.unlinkSync(tempRestorePath) } catch {}
        return { success: false, error: 'Seçilen dosya geçerli bir SQLite veritabanı değil.' }
      }

      // Take a safety snapshot of current DB before replacing
      this.ensureDir(this.backupDir)
      if (fs.existsSync(targetDbPath)) {
        await this.createPreRestoreSnapshot(targetDbPath)
      }

      // Close DB, remove WAL/SHM, and atomically swap
      this.db.close()
      for (const suffix of ['-wal', '-shm', '-journal']) {
        const sidecar = `${targetDbPath}${suffix}`
        if (fs.existsSync(sidecar)) {
          try { fs.unlinkSync(sidecar) } catch {}
        }
      }

      fs.renameSync(tempRestorePath, targetDbPath)
      return { success: true, requiresRelaunch: true }
    } catch (error) {
      if (fs.existsSync(tempRestorePath)) {
        try { fs.unlinkSync(tempRestorePath) } catch {}
      }
      console.error('Restore backup failed:', error)
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error)
      }
    }
  }

  /**
   * Snapshot of the live DB taken right before a restore. Encrypted with the
   * recovery passphrase when encrypted backups are enabled, so it never leaves
   * a plaintext copy of client data behind.
   */
  private async createPreRestoreSnapshot(targetDbPath: string): Promise<void> {
    const plainPath = join(this.backupDir, `${PRE_RESTORE_PREFIX}${Date.now()}.db`)
    try {
      await this.db.exportPlainCopy(plainPath)
    } catch (err) {
      if (this.db.isEncrypted) throw err
      fs.copyFileSync(targetDbPath, plainPath)
    }

    const shouldEncrypt =
      this.db.getSetting('app_encrypt_backups') === 'true' &&
      Boolean(this.authManager?.hasBackupPassphrase())
    if (shouldEncrypt && this.authManager) {
      const encOk = await this.authManager.encryptFile(plainPath, `${plainPath}.enc`)
      if (!encOk) {
        try { fs.unlinkSync(plainPath) } catch {}
        throw new Error('Geri yükleme öncesi güvenlik kopyası şifrelenemedi; işlem iptal edildi.')
      }
      try { fs.unlinkSync(plainPath) } catch {}
    }

    this.cleanPreRestoreSnapshots()
  }

  private cleanPreRestoreSnapshots(): void {
    try {
      const snapshots = fs
        .readdirSync(this.backupDir)
        .filter((f) => f.startsWith(PRE_RESTORE_PREFIX))
        .map((f) => ({ fullPath: join(this.backupDir, f), mtime: fs.statSync(join(this.backupDir, f)).mtimeMs }))
        .sort((a, b) => b.mtime - a.mtime)
      for (const item of snapshots.slice(MAX_PRE_RESTORE_SNAPSHOTS)) {
        try { fs.unlinkSync(item.fullPath) } catch {}
      }
    } catch (err) {
      console.error('Error cleaning pre-restore snapshots:', err)
    }
  }

  private cleanOldBackups(dirPath: string, now: Date = new Date()): void {
    try {
      if (!fs.existsSync(dirPath)) return

      const items = fs
        .readdirSync(dirPath)
        .filter(
          (file) =>
            file.startsWith('lexledger_backup_') &&
            (file.endsWith('.db') || file.endsWith('.db.enc'))
        )
        .map((file) => {
          const fullPath = join(dirPath, file)
          const time = parseBackupTimestamp(file) ?? fs.statSync(fullPath).mtime
          return { id: fullPath, time }
        })

      for (const fullPath of selectBackupsToDelete(items, now)) {
        try {
          fs.unlinkSync(fullPath)
        } catch (err) {
          console.error(`Failed to delete older backup file: ${fullPath}`, err)
        }
      }
    } catch (err) {
      console.error(`Error cleaning old backups in ${dirPath}:`, err)
    }
  }
}
