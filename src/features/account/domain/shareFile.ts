import { Platform, Share } from 'react-native';

/** Lets the user save or send a text file: share sheet on phones, a download on the web. */
export async function shareTextFile(input: {
  fileName: string;
  title: string;
  content: string;
}): Promise<void> {
  if (Platform.OS === 'web') {
    const blob = new Blob([input.content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = input.fileName;
    link.click();
    URL.revokeObjectURL(url);
    return;
  }
  await Share.share({ title: input.title, message: input.content });
}
