import { getDocumentAsync } from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';

/** Writes the backup to a private temporary file and opens the share sheet. Rejects if that is impossible. */
export async function shareBackup(text: string, fileName: string): Promise<void> {
  if (!(await isAvailableAsync())) throw new Error('Sharing is not available');
  // Kept until the next backup: the receiving app may still be reading after shareAsync resolves.
  const dir = new Directory(Paths.cache, 'backup');
  if (dir.exists) dir.delete();
  dir.create({ intermediates: true });
  const file = new File(dir, fileName.replace(/[\\/:*?"<>|]/g, '-'));
  file.create();
  file.write(text);
  if ((await file.text()) !== text) throw new Error('Backup file was not written completely');
  await shareAsync(file.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: fileName });
}

/** Text of the chosen file, or null if the user cancelled. Pass it to readBackup. */
export async function pickBackup(): Promise<string | null> {
  // Any type: phones often do not label a .json file from WhatsApp as JSON.
  const picked = await getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
  const asset = picked.canceled ? undefined : picked.assets[0];
  if (!asset) return null;
  const file = new File(asset.uri);
  try {
    // Somebody picked a video: do not load it. readBackup answers 'not_json' for ''.
    if (file.size > 50_000_000) return '';
    return await file.text();
  } finally {
    try {
      file.delete(); // only our cached copy
    } catch {
      // The system clears the cache by itself.
    }
  }
}
