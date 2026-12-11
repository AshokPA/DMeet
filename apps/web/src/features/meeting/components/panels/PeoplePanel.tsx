import { useDeferredValue, useState } from 'react';
import { Search } from 'lucide-react';
import { useLocalMedia, useParticipants } from '@dmeet/react';
import { useTranslation } from 'react-i18next';
import { TextField, Typography } from '@/components/ui';
import { HostControls } from './HostControls';
import { ParticipantRow } from './ParticipantRow';
import { BlockedList } from './BlockedList';
import { WaitingList } from './WaitingList';

export function PeoplePanel() {
  const { t } = useTranslation();
  const participants = useParticipants();
  const { canModerate } = useLocalMedia();
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query.trim().toLocaleLowerCase());
  const shown = deferred ? participants.filter((p) => p.displayName.toLocaleLowerCase().includes(deferred)) : participants;

  return (
    <div className="scrollbar-thin flex-1 space-y-5 overflow-y-auto px-4 pb-4">
      <TextField label={t('people.search')} hideLabel startIcon={Search} placeholder={t('people.search')} value={query} onChange={(e) => setQuery(e.target.value)} type="search" />
      {canModerate && <HostControls />}
      {canModerate && <WaitingList />}
      {canModerate && <BlockedList />}
      <section className="space-y-1">
        <Typography variant="overline">{t('people.inMeeting', { count: participants.length })}</Typography>
        <ul className="-mx-2 space-y-0.5">
          {shown.map((p) => (
            <ParticipantRow key={p.id} participant={p} />
          ))}
        </ul>
      </section>
    </div>
  );
}
