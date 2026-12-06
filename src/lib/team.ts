import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

export type Member = { user_id: string; email: string; role: 'direction' | 'staff' }

/** Membres de l'équipe d'un golf (direction et terrain), pour confier des tickets et afficher les noms. */
export function useTeam(tenantId: string) {
  const [members, setMembers] = useState<Member[]>([])
  const reload = useCallback(async () => {
    const { data } = await supabase.rpc('member_emails', { t: tenantId })
    setMembers(((data ?? []) as Member[]).sort((a, b) => a.email.localeCompare(b.email)))
  }, [tenantId])
  useEffect(() => { void reload() }, [reload])
  return { members, reload }
}

/** « jean.dupont@golf.fr » → « jean.dupont » */
export const shortName = (email?: string) => (email ? email.split('@')[0] : '')
