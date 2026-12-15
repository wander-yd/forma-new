// Choosing files on a phone (P4, docs/design/phone-notes.md section 3): 📷 opens the camera, 🖼 the gallery, 📎 the
// phone's file picker. Each is the system's own picker behind a hidden file input, so Forma needs no permission of its own.

export type PickKind = 'camera' | 'photos' | 'files';

export interface Pick {
  /** What the picker shows (an input's accept). */
  accept: string;
  /** Open the camera instead of a list ("environment": the back one). */
  capture?: 'environment';
  multiple: boolean;
}

export const PICKS: Record<PickKind, Pick> = {
  camera: { accept: 'image/*', capture: 'environment', multiple: false },
  photos: { accept: 'image/*,video/*', multiple: true },
  files: { accept: '*/*', multiple: true },
};

/** Opens the system picker; the chosen files, or none when it was closed. Call it from a tap (a browser opens a picker for nothing else). */
export function pickFiles(doc: Document, kind: PickKind): Promise<File[]> {
  const pick = PICKS[kind];
  return new Promise((resolve) => {
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = pick.accept;
    input.multiple = pick.multiple;
    input.hidden = true;
    if (pick.capture) input.setAttribute('capture', pick.capture);
    const done = (): void => {
      const files = Array.from(input.files ?? []);
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', done);
    input.addEventListener('cancel', done);
    doc.body.appendChild(input);
    input.click();
  });
}
