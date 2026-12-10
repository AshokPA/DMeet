import { createFileRoute } from '@tanstack/react-router';
import { NewMeetingPage } from '@/features/meeting-setup/NewMeetingPage';

/** `/new`: an instant meeting in one step (like meet.new). `/new?options=1` opens the options first. */
export const Route = createFileRoute('/new')({
  validateSearch: (search: Record<string, unknown>): { options?: boolean } => (search.options === 1 || search.options === '1' || search.options === true ? { options: true } : {}),
  component: function NewRoute() {
    const { options } = Route.useSearch();
    return <NewMeetingPage options={!!options} />;
  },
});
