import { lazy, Suspense } from 'react';
import { Spinner } from '@/components/ui';
import type { BackgroundPickerProps } from './BackgroundPicker';

const Picker = lazy(() => import('./BackgroundPicker'));

/** The background picker, in its own chunk: loaded when someone first opens it. */
export function LazyBackgroundPicker(props: BackgroundPickerProps) {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-8">
          <Spinner />
        </div>
      }
    >
      <Picker {...props} />
    </Suspense>
  );
}
