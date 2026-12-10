import { lazy, Suspense, useState } from 'react';
import type { MeetingSetupDialogProps } from './MeetingSetupDialog';

const MeetingSetupDialog = lazy(() => import('./MeetingSetupDialog').then((m) => ({ default: m.MeetingSetupDialog })));

/** The meeting options dialog, downloaded the first time it opens (the home page doesn't carry the form). */
export function LazyMeetingSetupDialog(props: MeetingSetupDialogProps) {
  const [wanted, setWanted] = useState(props.open);
  if (props.open && !wanted) setWanted(true);
  if (!wanted) return null;
  return (
    <Suspense fallback={null}>
      <MeetingSetupDialog {...props} />
    </Suspense>
  );
}
