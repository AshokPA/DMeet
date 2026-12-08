import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';
import { Badge } from '@/components/ui';

/** Health score 0–100 with an icon, so it never relies on color alone. */
export function HealthBadge({ score }: { score: number | null }) {
  if (score === null) return <Badge>—</Badge>;
  if (score >= 80)
    return (
      <Badge tone="success">
        <CircleCheck aria-hidden />
        {score}
      </Badge>
    );
  if (score >= 50)
    return (
      <Badge tone="warning">
        <TriangleAlert aria-hidden />
        {score}
      </Badge>
    );
  return (
    <Badge tone="danger">
      <CircleAlert aria-hidden />
      {score}
    </Badge>
  );
}
