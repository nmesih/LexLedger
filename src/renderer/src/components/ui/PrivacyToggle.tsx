import React from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { usePrivacyMode } from '../../utils/usePrivacyMode'

export const PrivacyToggle: React.FC = () => {
  const { isMasked, toggleMask } = usePrivacyMode()
  const label = isMasked ? 'Miktarları Göster' : 'Miktarları Gizle'
  return (
    <button
      type="button"
      onClick={toggleMask}
      title={label}
      className="inline-flex items-center gap-2 px-3 py-1.5 bg-white hover:bg-slate-50 text-slate-700 rounded-lg border border-slate-200 shadow-sm text-xs font-semibold transition-colors cursor-pointer"
    >
      {isMasked ? <Eye className="w-4 h-4 text-[#C9A84C]" /> : <EyeOff className="w-4 h-4 text-slate-400" />}
      <span>{label}</span>
    </button>
  )
}

export default PrivacyToggle
