import { createFileRoute } from '@tanstack/react-router';
import { PortalLayout } from '@/features/portal/PortalLayout';

export const Route = createFileRoute('/app')({ component: PortalLayout });
