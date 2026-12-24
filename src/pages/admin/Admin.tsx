import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { useApp } from '../../lib/app'
import { PageHeader, Tabs } from '../../components/ui'
import { ParticipantsAdmin } from './ParticipantsAdmin'
import { RoundsAdmin } from './RoundsAdmin'
import { CategoriesAdmin } from './CategoriesAdmin'
import { PredictionsAdmin } from './PredictionsAdmin'
import { StatsAdmin } from './StatsAdmin'
import { PointsAdmin } from './PointsAdmin'
import { ModerationAdmin } from './ModerationAdmin'
import { SettingsAdmin } from './SettingsAdmin'
import { ExportAdmin } from './ExportAdmin'
import { LogAdmin } from './LogAdmin'
import { MorningAdmin } from './MorningAdmin'
import { GamesAdmin } from './GamesAdmin'
import { TestAdmin } from './TestAdmin'

type Tab = 'spellen' | 'ochtend' | 'deelnemers' | 'rondes' | 'categorieen' | 'voorspellingen' | 'statistieken' | 'punten' | 'moderatie' | 'finale' | 'export' | 'logboek' | 'test'

export default function Admin() {
  const { me } = useApp()
  const [tab, setTab] = useState<Tab>('rondes')
  if (!me?.is_admin) return <Navigate to="/" replace />
  return (
    <div>
      <PageHeader title="Beheer" subtitle="Alleen voor beheerders" icon={<ShieldCheck className="text-orange-400" />} />
      <Tabs
        value={tab}
        onChange={setTab}
        options={[
          { value: 'rondes', label: 'Stemrondes' },
          { value: 'test', label: 'Feedback & test' },
          { value: 'spellen', label: 'Spellen & meldingen' },
          { value: 'deelnemers', label: 'Deelnemers' },
          { value: 'voorspellingen', label: 'Voorspellingen' },
          { value: 'punten', label: 'Punten & awards' },
          { value: 'statistieken', label: 'Skistatistieken' },
          { value: 'categorieen', label: 'Categorieën' },
          { value: 'moderatie', label: 'Moderatie' },
          { value: 'finale', label: 'Finale & instellingen' },
          { value: 'export', label: 'Export' },
          { value: 'logboek', label: 'Logboek' },
        ]}
      />
      {tab === 'spellen' && <GamesAdmin />}
      {tab === 'ochtend' && <MorningAdmin />}
      {tab === 'deelnemers' && <ParticipantsAdmin />}
      {tab === 'rondes' && <RoundsAdmin />}
      {tab === 'categorieen' && <CategoriesAdmin />}
      {tab === 'voorspellingen' && <PredictionsAdmin />}
      {tab === 'statistieken' && <StatsAdmin />}
      {tab === 'punten' && <PointsAdmin />}
      {tab === 'moderatie' && <ModerationAdmin />}
      {tab === 'finale' && <SettingsAdmin />}
      {tab === 'export' && <ExportAdmin />}
      {tab === 'logboek' && <LogAdmin />}
      {tab === 'test' && <TestAdmin />}
    </div>
  )
}
