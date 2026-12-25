import React, { useEffect, useMemo, useState } from 'react'
import { FileDown, Loader2 } from 'lucide-react'
import type { Fee, ClientExpense, FeePayment } from '../../types'
import { buildClientStatement, StatementKind } from '../../utils/clientStatement'
import { formatTrDate } from '../../utils/date'
import { MASKED_AMOUNT } from '../../utils/privacyMode'
import { usePrivacyMode } from '../../utils/usePrivacyMode'

interface Props {
  clientId: number
  clientName: string
  fees: Fee[]
  expenses: ClientExpense[]
}

const formatCurrency = (v: number): string =>
  (v || 0).toLocaleString('tr-TR', { style: 'currency', currency: 'TRY' })

const KIND_LABEL: Record<StatementKind, string> = {
  FEE: 'Ücret',
  EXPENSE: 'Masraf',
  PAYMENT: 'Tahsilat',
  REIMBURSEMENT: 'İade'
}
const KIND_STYLE: Record<StatementKind, string> = {
  FEE: 'bg-slate-100 text-slate-700',
  EXPENSE: 'bg-amber-50 text-amber-700',
  PAYMENT: 'bg-emerald-50 text-emerald-700',
  REIMBURSEMENT: 'bg-emerald-50 text-emerald-700'
}

export const ClientStatementTab: React.FC<Props> = ({ clientId, clientName, fees, expenses }) => {
  const { isMasked } = usePrivacyMode()
  const money = (v: number): string => (isMasked ? MASKED_AMOUNT : formatCurrency(v))
  const [payments, setPayments] = useState<FeePayment[]>([])
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    let alive = true
    window.api.feePayments
      .getByClientId(clientId)
      .then((p) => alive && setPayments(p || []))
      .catch(() => alive && setPayments([]))
    return () => {
      alive = false
    }
  }, [clientId, fees])

  const statement = useMemo(
    () => buildClientStatement({ fees, payments, expenses, from: from || undefined, to: to || undefined }),
    [fees, payments, expenses, from, to]
  )

  const exportPdf = async (): Promise<void> => {
    setExporting(true)
    try {
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
        import('jspdf'),
        import('jspdf-autotable')
      ])
      const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
      let font = 'helvetica'
      let custom = false
      try {
        const fonts = await window.api.reports.getPdfFonts?.()
        if (fonts?.regular) {
          doc.addFileToVFS('Arial-Regular.ttf', fonts.regular)
          doc.addFont('Arial-Regular.ttf', 'ArialCustom', 'normal')
          if (fonts.bold) {
            doc.addFileToVFS('Arial-Bold.ttf', fonts.bold)
            doc.addFont('Arial-Bold.ttf', 'ArialCustom', 'bold')
          }
          font = 'ArialCustom'
          custom = true
        }
      } catch {
        /* fall back to helvetica */
      }
      const safe = (s: string): string =>
        custom
          ? s
          : s.replace(/ı/g, 'i').replace(/İ/g, 'I').replace(/ş/g, 's').replace(/Ş/g, 'S')
              .replace(/ğ/g, 'g').replace(/Ğ/g, 'G').replace(/ü/g, 'u').replace(/Ü/g, 'U')
              .replace(/ö/g, 'o').replace(/Ö/g, 'O').replace(/ç/g, 'c').replace(/Ç/g, 'C')
              .replace(/—/g, '-')
      const tl = (v: number): string =>
        v.toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' TL'

      let office = 'Hukuk Bürosu'
      try {
        const saved = await window.api.settings.get('office_name')
        if (typeof saved === 'string' && saved.trim()) office = saved.trim()
      } catch {
        /* default */
      }

      doc.setFont(font, 'bold')
      doc.setFontSize(15)
      doc.text(safe(office), 15, 18)
      doc.setFont(font, 'normal')
      doc.setFontSize(11)
      doc.text(safe('Cari Hesap Ekstresi'), 15, 26)
      doc.setFontSize(9)
      doc.text(safe(`Müvekkil: ${clientName}`), 15, 32)
      const range = from || to ? `${from ? formatTrDate(from) : '…'} – ${to ? formatTrDate(to) : '…'}` : 'Tüm hareketler'
      doc.text(safe(`Dönem: ${range}`), 15, 37)
      doc.text(safe(`Düzenleme tarihi: ${new Date().toLocaleDateString('tr-TR')}`), 195, 32, { align: 'right' })

      autoTable(doc, {
        startY: 43,
        margin: { left: 15, right: 15 },
        head: [['Tarih', 'Tür', 'Açıklama', 'Borç', 'Alacak', 'Bakiye'].map(safe)],
        body: statement.rows.map((r) => [
          formatTrDate(r.date),
          safe(KIND_LABEL[r.kind]),
          safe(r.description),
          r.debit ? tl(r.debit) : '',
          r.credit ? tl(r.credit) : '',
          tl(r.balance)
        ]),
        foot: [['', '', safe('Toplam'), tl(statement.totalDebit), tl(statement.totalCredit), tl(statement.balance)]],
        theme: 'striped',
        headStyles: { fillColor: [15, 27, 45], textColor: [201, 168, 76], font },
        footStyles: { fillColor: [241, 245, 249], textColor: [15, 27, 45], font },
        styles: { font, fontSize: 8.5 },
        columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } }
      })
      const safeName = clientName.replace(/[^\p{L}\p{N}_-]+/gu, '_')
      doc.save(`${safeName}_Cari_Ekstre.pdf`)
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200/90 p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-800">Cari Hesap Ekstresi</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Ücretler ve ofisin ödediği masraflar borç; tahsilat ve iadeler alacak yazılır.
          </p>
        </div>
        <div className="flex items-end gap-2 text-xs text-slate-600">
          <label className="flex flex-col gap-1">
            Başlangıç
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="border border-slate-300 rounded-md px-2 py-1.5 text-sm" />
          </label>
          <label className="flex flex-col gap-1">
            Bitiş
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="border border-slate-300 rounded-md px-2 py-1.5 text-sm" />
          </label>
          <button
            onClick={exportPdf}
            disabled={exporting || statement.rows.length === 0}
            className="flex items-center gap-2 bg-[#0F1B2D] text-white px-3 py-2 rounded-md text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
            PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="text-xs text-slate-500">Toplam borç</div>
          <div className="text-sm font-bold text-slate-800">{money(statement.totalDebit)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="text-xs text-slate-500">Toplam alacak</div>
          <div className="text-sm font-bold text-emerald-700">{money(statement.totalCredit)}</div>
        </div>
        <div className="rounded-lg border border-[#C9A84C]/50 bg-[#C9A84C]/5 p-3">
          <div className="text-xs text-slate-500">Güncel bakiye (müvekkil borcu)</div>
          <div className={`text-sm font-bold ${isMasked ? 'text-slate-500' : statement.balance > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
            {money(statement.balance)}
          </div>
        </div>
      </div>

      {statement.rows.length === 0 ? (
        <p className="text-sm text-slate-500 py-6 text-center">Bu dönemde hareket yok.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
              <th className="py-2 pr-3 font-medium">Tarih</th>
              <th className="py-2 pr-3 font-medium">Açıklama</th>
              <th className="py-2 pr-3 font-medium text-right">Borç</th>
              <th className="py-2 pr-3 font-medium text-right">Alacak</th>
              <th className="py-2 font-medium text-right">Bakiye</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {statement.rows.map((r) => (
              <tr key={r.key}>
                <td className="py-2 pr-3 whitespace-nowrap text-slate-600">{formatTrDate(r.date)}</td>
                <td className="py-2 pr-3">
                  <span className={`mr-2 px-1.5 py-0.5 rounded text-[11px] font-semibold ${KIND_STYLE[r.kind]}`}>
                    {KIND_LABEL[r.kind]}
                  </span>
                  {r.description}
                </td>
                <td className="py-2 pr-3 text-right tabular-nums">{r.debit ? money(r.debit) : ''}</td>
                <td className="py-2 pr-3 text-right tabular-nums text-emerald-700">{r.credit ? money(r.credit) : ''}</td>
                <td className="py-2 text-right font-semibold tabular-nums">{money(r.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

export default ClientStatementTab
