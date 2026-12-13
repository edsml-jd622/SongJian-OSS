import { attachmentMimeTypes } from './possessions';

export type PrivateFile = {
 id: string;
 stop: string | null;
 name: string;
 mime: typeof attachmentMimeTypes[number];
 size: number;
 uploaded: string;
 linked?: true;
};
export const privateFileMime = (value: string | null) => attachmentMimeTypes.find(mime => mime === value);

export function selectedPrivateFileMime(file: File) {
 const extension = file.name.split('.').at(-1)?.toLowerCase();
 return privateFileMime(file.type) ?? (extension === 'pdf' ? 'application/pdf' :
  extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' :
  extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : undefined);
}
