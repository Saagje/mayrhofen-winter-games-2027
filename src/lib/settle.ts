import type { Expense, ExpenseShare } from './types'

export type Balance = { participant_id: string; paid: number; share: number; balance: number }
export type Transfer = { from: string; to: string; cents: number }

export function computeBalances(ids: string[], expenses: Expense[], shares: ExpenseShare[]): Balance[] {
  const map = new Map<string, Balance>()
  const get = (id: string) => {
    if (!map.has(id)) map.set(id, { participant_id: id, paid: 0, share: 0, balance: 0 })
    return map.get(id)!
  }
  ids.forEach(get)
  for (const e of expenses) get(e.paid_by).paid += e.amount_cents
  for (const s of shares) get(s.participant_id).share += s.share_cents
  for (const b of map.values()) b.balance = b.paid - b.share
  return [...map.values()]
}

/** Minimaal aantal overboekingen (gulzig: grootste schuldenaar betaalt grootste ontvanger). */
export function settle(balances: Balance[]): Transfer[] {
  const debtors = balances.filter((b) => b.balance < 0).map((b) => ({ id: b.participant_id, amt: -b.balance }))
  const creditors = balances.filter((b) => b.balance > 0).map((b) => ({ id: b.participant_id, amt: b.balance }))
  debtors.sort((a, b) => b.amt - a.amt)
  creditors.sort((a, b) => b.amt - a.amt)
  const out: Transfer[] = []
  let i = 0
  let j = 0
  while (i < debtors.length && j < creditors.length) {
    const pay = Math.min(debtors[i].amt, creditors[j].amt)
    if (pay > 0) out.push({ from: debtors[i].id, to: creditors[j].id, cents: pay })
    debtors[i].amt -= pay
    creditors[j].amt -= pay
    if (debtors[i].amt === 0) i++
    if (creditors[j].amt === 0) j++
  }
  return out
}
