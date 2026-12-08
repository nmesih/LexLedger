/**
 * Which `settings` rows the renderer may touch through the generic
 * settings:get / settings:set channel. Security-sensitive keys (PIN hash/salt,
 * PIN enabled flag, backup passphrase, encryption flag, lockout counters) are
 * managed only through the dedicated auth:* handlers, which enforce PIN checks.
 */
const RENDERER_WRITABLE = new Set(['office_name', 'google_drive_path'])
const RENDERER_READABLE = new Set([...RENDERER_WRITABLE])

export function canRendererWriteSetting(key: unknown): key is string {
  return typeof key === 'string' && RENDERER_WRITABLE.has(key)
}

export function canRendererReadSetting(key: unknown): key is string {
  return typeof key === 'string' && RENDERER_READABLE.has(key)
}

export function filterRendererSettings(all: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(all)) {
    if (RENDERER_READABLE.has(k)) out[k] = v
  }
  return out
}
