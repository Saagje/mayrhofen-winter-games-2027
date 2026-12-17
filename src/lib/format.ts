export const euro = (cents: number) =>
  new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR' }).format(cents / 100)

export const num = (n: number, digits = 0) =>
  new Intl.NumberFormat('nl-NL', { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(n)

/** "12,50" of "12.50" → 1250 centen. */
export function parseEuro(input: string): number | null {
  const clean = input.replace(/[€\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return null
  return Math.round(parseFloat(clean) * 100)
}

export function displayName(p?: { name: string; nickname: string | null } | null) {
  if (!p) return 'Onbekend'
  return p.nickname ? `${p.name} “${p.nickname}”` : p.name
}
