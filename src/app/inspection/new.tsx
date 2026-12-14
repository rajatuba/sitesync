import { router } from 'expo-router';

import { getServices } from '@/services';
import { InspectionForm } from '@/ui/components/InspectionForm';
import { PhotoTiles } from '@/ui/components/PhotoTiles';
import { useDraftPhotos } from '@/ui/useDraftPhotos';

/** Creates an inspection. Photos can be added before it is saved; all of it is saved at once. */
export default function NewInspectionScreen() {
  const { draft, processing, addPhotos, removePhoto, markSaved } = useDraftPhotos();
  return (
    <InspectionForm
      photos={
        <PhotoTiles
          photos={draft.photos}
          processing={processing}
          onAdd={addPhotos}
          onRemove={removePhoto}
        />
      }
      hasOtherChanges={draft.photos.length > 0 || processing > 0}
      busy={processing > 0}
      onSubmit={async (fields) => {
        await getServices().commands.createInspection(fields, draft);
        markSaved();
        return { saved: true };
      }}
      onSaved={() => router.replace({ pathname: '/inspection/[id]', params: { id: draft.id } })}
    />
  );
}
