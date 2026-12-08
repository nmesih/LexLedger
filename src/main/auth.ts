import crypto from 'crypto'
import fs from 'fs'
import { Database } from './database'

export interface AuthSettings {
  pinEnabled: boolean
  autoLockMinutes: number
  encryptBackups: boolean
  hasBackupPassphrase: boolean
}

export interface SecretProtector {
  isAvailable: () => boolean
  encrypt: (plain: string) => string
  decrypt: (encoded: string) => string
}

export interface VerifyPinResult {
  success: boolean
  error?: string
  remainingAttempts?: number
  lockoutRemainingSeconds?: number
}

const MAGIC_HEADER = Buffer.from('LEXLEDGER_ENC_V1') // 16 bytes exactly
const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1 }
const MAX_ATTEMPTS_BEFORE_LOCKOUT = 5
const BASE_LOCKOUT_MS = 30_000
const MAX_LOCKOUT_MS = 15 * 60_000
const FAILED_ATTEMPTS_KEY = 'app_pin_failed_attempts'
const LOCKOUT_UNTIL_KEY = 'app_pin_lockout_until'

export class AuthManager {
  private db: Database
  private locked: boolean = false
  private secretProtector?: SecretProtector

  constructor(db: Database, secretProtector?: SecretProtector) {
    this.db = db
    this.secretProtector = secretProtector
    // On cold boot, if PIN is enabled, app starts locked
    this.locked = this.isPinSet()
  }

  /**
   * Check if PIN protection is active in settings
   */
  public isPinSet(): boolean {
    const enabled = this.db.getSetting('app_pin_enabled')
    const hash = this.db.getSetting('app_pin_hash')
    const salt = this.db.getSetting('app_pin_salt')
    return enabled === 'true' && Boolean(hash) && Boolean(salt)
  }

  /**
   * Check if current session is locked
   */
  public isLocked(): boolean {
    if (!this.isPinSet()) {
      return false
    }
    return this.locked
  }

  /**
   * Lock the current session immediately
   */
  public lock(): void {
    if (this.isPinSet()) {
      this.locked = true
    }
  }

  /**
   * Unlock without PIN check (internal use only, e.g. after successful setPin)
   */
  public forceUnlock(): void {
    this.locked = false
    this.resetFailedAttempts()
  }

  // Failed-attempt state is persisted so that restarting the app does not
  // reset the brute-force lockout.
  private getFailedAttempts(): number {
    const n = parseInt(this.db.getSetting(FAILED_ATTEMPTS_KEY) || '0', 10)
    return isNaN(n) ? 0 : n
  }

  private getLockoutUntil(): number | null {
    const n = parseInt(this.db.getSetting(LOCKOUT_UNTIL_KEY) || '', 10)
    return isNaN(n) || n <= 0 ? null : n
  }

  private resetFailedAttempts(): void {
    this.db.setSetting(FAILED_ATTEMPTS_KEY, '0')
    this.db.setSetting(LOCKOUT_UNTIL_KEY, '')
  }

  /**
   * Verify user entered PIN
   */
  public verifyPin(pin: string): VerifyPinResult {
    // If PIN is not enabled, always success
    if (!this.isPinSet()) {
      this.locked = false
      return { success: true }
    }

    const now = Date.now()
    const lockoutUntil = this.getLockoutUntil()
    if (lockoutUntil && now < lockoutUntil) {
      const remainingSeconds = Math.ceil((lockoutUntil - now) / 1000)
      return {
        success: false,
        error: `Çok fazla hatalı deneme yapıldı. Lütfen ${remainingSeconds} saniye bekleyin.`,
        lockoutRemainingSeconds: remainingSeconds
      }
    }

    const storedHash = this.db.getSetting('app_pin_hash') || ''
    const storedSalt = this.db.getSetting('app_pin_salt') || ''

    try {
      const saltBuf = Buffer.from(storedSalt, 'hex')
      const targetHashBuf = Buffer.from(storedHash, 'hex')

      const calculatedHash = crypto.scryptSync(pin, saltBuf, 64, SCRYPT_PARAMS)

      if (
        targetHashBuf.length === calculatedHash.length &&
        crypto.timingSafeEqual(targetHashBuf, calculatedHash)
      ) {
        // Success
        this.locked = false
        this.resetFailedAttempts()
        return { success: true }
      }
    } catch (err) {
      console.error('PIN verification error:', err)
    }

    // Failed attempt
    const failedAttempts = this.getFailedAttempts() + 1
    this.db.setSetting(FAILED_ATTEMPTS_KEY, String(failedAttempts))
    const remainingAttempts = Math.max(0, MAX_ATTEMPTS_BEFORE_LOCKOUT - failedAttempts)

    if (failedAttempts >= MAX_ATTEMPTS_BEFORE_LOCKOUT) {
      // 30s, then doubling for each further failure, capped at 15 minutes
      const exponent = failedAttempts - MAX_ATTEMPTS_BEFORE_LOCKOUT
      const lockoutMs = Math.min(MAX_LOCKOUT_MS, BASE_LOCKOUT_MS * 2 ** exponent)
      this.db.setSetting(LOCKOUT_UNTIL_KEY, String(Date.now() + lockoutMs))
      const seconds = Math.ceil(lockoutMs / 1000)
      return {
        success: false,
        error: `Çok fazla hatalı deneme! Güvenliğiniz için ${seconds} saniye süreyle kilitlendi.`,
        remainingAttempts: 0,
        lockoutRemainingSeconds: seconds
      }
    }

    return {
      success: false,
      error: `Hatalı PIN. Kalan deneme hakkı: ${remainingAttempts}`,
      remainingAttempts
    }
  }

  /**
   * Set a new PIN (or update existing PIN)
   */
  public setPin(currentPin: string | null, newPin: string): { success: boolean; error?: string } {
    if (!newPin || typeof newPin !== 'string' || newPin.length < 4 || newPin.length > 12) {
      return { success: false, error: 'PIN en az 4, en fazla 12 karakterden oluşmalıdır.' }
    }

    // If PIN is already set, verify current PIN first
    if (this.isPinSet()) {
      if (!currentPin) {
        return { success: false, error: 'Mevcut PIN girilmelidir.' }
      }
      const verify = this.verifyPin(currentPin)
      if (!verify.success) {
        return { success: false, error: verify.error || 'Mevcut PIN hatalı.' }
      }
    }

    const salt = crypto.randomBytes(32)
    const hash = crypto.scryptSync(newPin, salt, 64, SCRYPT_PARAMS)

    this.db.setSetting('app_pin_enabled', 'true')
    this.db.setSetting('app_pin_hash', hash.toString('hex'))
    this.db.setSetting('app_pin_salt', salt.toString('hex'))

    // Ensure auto-lock has a default if not set
    if (!this.db.getSetting('app_auto_lock_minutes')) {
      this.db.setSetting('app_auto_lock_minutes', '15')
    }

    this.locked = false
    this.resetFailedAttempts()

    return { success: true }
  }

  /**
   * Remove PIN protection (requires entering current PIN)
   */
  public removePin(currentPin: string): { success: boolean; error?: string } {
    if (!this.isPinSet()) {
      return { success: true }
    }

    const verify = this.verifyPin(currentPin)
    if (!verify.success) {
      return { success: false, error: verify.error || 'Mevcut PIN hatalı.' }
    }

    this.db.setSetting('app_pin_enabled', 'false')
    this.db.setSetting('app_pin_hash', '')
    this.db.setSetting('app_pin_salt', '')
    this.locked = false
    this.resetFailedAttempts()

    return { success: true }
  }

  /**
   * Get authentication and lock settings
   */
  public getSettings(): AuthSettings {
    const pinEnabled = this.isPinSet()
    const autoLockMinutesRaw = this.db.getSetting('app_auto_lock_minutes')
    const autoLockMinutes = autoLockMinutesRaw !== null ? parseInt(autoLockMinutesRaw, 10) : 15
    const encryptBackupsRaw = this.db.getSetting('app_encrypt_backups')
    const encryptBackups = encryptBackupsRaw === 'true'

    return {
      pinEnabled,
      autoLockMinutes: isNaN(autoLockMinutes) ? 15 : autoLockMinutes,
      encryptBackups,
      hasBackupPassphrase: this.hasBackupPassphrase()
    }
  }

  public hasBackupPassphrase(): boolean {
    const stored = this.db.getSetting('app_backup_passphrase_enc')
    return Boolean(stored && stored.length > 0)
  }

  public setBackupPassphrase(passphrase: string): { success: boolean; error?: string } {
    if (!passphrase || typeof passphrase !== 'string' || passphrase.length < 6) {
      return { success: false, error: 'Yedek kurtarma parolası en az 6 karakter olmalıdır.' }
    }

    if (this.secretProtector?.isAvailable()) {
      const encrypted = this.secretProtector.encrypt(passphrase)
      this.db.setSetting('app_backup_passphrase_enc', `safe:${encrypted}`)
    } else {
      // Fallback only if OS keychain is unavailable (e.g. headless Linux/tests)
      const encoded = Buffer.from(passphrase, 'utf-8').toString('base64')
      this.db.setSetting('app_backup_passphrase_enc', `b64:${encoded}`)
    }
    return { success: true }
  }

  private getBackupPassphrase(): string | null {
    const stored = this.db.getSetting('app_backup_passphrase_enc')
    if (!stored) return null

    try {
      if (stored.startsWith('safe:') && this.secretProtector?.isAvailable()) {
        return this.secretProtector.decrypt(stored.slice(5))
      }
      if (stored.startsWith('b64:')) {
        return Buffer.from(stored.slice(4), 'base64').toString('utf-8')
      }
    } catch (err) {
      console.error('Failed to read backup passphrase:', err)
    }
    return null
  }

  /**
   * Update lock settings
   */
  public updateSettings(settings: Partial<AuthSettings>): { success: boolean } {
    if (typeof settings.autoLockMinutes === 'number') {
      this.db.setSetting('app_auto_lock_minutes', String(settings.autoLockMinutes))
    }
    if (typeof settings.encryptBackups === 'boolean') {
      this.db.setSetting('app_encrypt_backups', settings.encryptBackups ? 'true' : 'false')
    }
    return { success: true }
  }

  // ─── AES-256-GCM BACKUP ENCRYPTION / DECRYPTION ───

  /**
   * Encrypt a database backup file using AES-256-GCM
   * Output file format:
   * [16B MAGIC] [16B SALT] [12B IV] [16B AUTH_TAG] [CIPHERTEXT...]
   */
  public async encryptFile(sourcePath: string, destPath: string, pinOrKey?: string): Promise<boolean> {
    try {
      if (!fs.existsSync(sourcePath)) {
        throw new Error('Kaynak dosya bulunamadı: ' + sourcePath)
      }

      const passphrase = pinOrKey || this.getBackupPassphrase()
      if (!passphrase) {
        throw new Error('Yedek şifreleme parolası tanımlanmamış.')
      }

      // If no pinOrKey passed, derive 256-bit AES key from recovery passphrase + random salt
      const salt = crypto.randomBytes(16)
      const iv = crypto.randomBytes(12)

      // Derive 256-bit AES key
      const key = crypto.scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 })

      const plaintext = fs.readFileSync(sourcePath)
      const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
      cipher.setAAD(MAGIC_HEADER)

      const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])
      const authTag = cipher.getAuthTag()

      // Assemble final encrypted file
      const finalBuffer = Buffer.concat([
        MAGIC_HEADER, // 16 bytes
        salt,         // 16 bytes
        iv,           // 12 bytes
        authTag,      // 16 bytes
        ciphertext
      ])

      fs.writeFileSync(destPath, finalBuffer)
      return true
    } catch (err) {
      console.error('File encryption error:', err)
      return false
    }
  }

  /**
   * Decrypt an encrypted backup file (.enc) back to SQLite database
   */
  public async decryptFile(sourcePath: string, destPath: string, pinOrKey?: string): Promise<boolean> {
    const res = await this.decryptFileWithResult(sourcePath, destPath, pinOrKey)
    return res.success
  }

  public async decryptFileWithResult(
    sourcePath: string,
    destPath: string,
    pinOrKey?: string
  ): Promise<{ success: boolean; error?: string }> {
    try {
      if (!fs.existsSync(sourcePath)) {
        return { success: false, error: 'Kaynak dosya bulunamadı: ' + sourcePath }
      }

      const fileData = fs.readFileSync(sourcePath)
      if (fileData.length < 60) {
        return { success: false, error: 'Dosya geçerli bir şifreli yedek değil (çok küçük).' }
      }

      const magic = fileData.subarray(0, 16)
      if (!magic.equals(MAGIC_HEADER)) {
        return { success: false, error: 'Geçersiz dosya formatı. LexLedger şifreli yedeği değil.' }
      }

      const passphrase = pinOrKey || this.getBackupPassphrase()
      if (!passphrase) {
        return { success: false, error: 'Şifre çözme parolası girilmedi veya sistemde kayıtlı değil.' }
      }

      const salt = fileData.subarray(16, 32)
      const iv = fileData.subarray(32, 44)
      const authTag = fileData.subarray(44, 60)
      const ciphertext = fileData.subarray(60)

      const key = crypto.scryptSync(passphrase, salt, 32, { N: 16384, r: 8, p: 1 })

      const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
      decipher.setAAD(MAGIC_HEADER)
      decipher.setAuthTag(authTag)

      const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()])
      fs.writeFileSync(destPath, plaintext)
      return { success: true }
    } catch (err) {
      console.error('File decryption error:', err)
      return {
        success: false,
        error: 'Yedek çözülemedi. Kurtarma parolası hatalı veya dosya bozuk olabilir.'
      }
    }
  }
}
