import { onBeforeUnmount, ref } from 'vue';
import { useInternalChatStore } from 'dashboard/stores/internalChat';

// ALLChat: loads the file of a message through the API (which checks who is asking) and exposes it as a
// temporary object URL for the image and the audio player. The download of a file does not go through
// memory: see `download`.
const CACHE_LIMIT = 30;
// Recent files, so scrolling back and forth does not download them again. Auditors never use it: each
// time an auditor opens a file it must reach the server, which writes it to the audit log.
const cache = new Map();

const cacheKey = (message, attachment) =>
  `${message.channel_id}:${message.id}:${attachment.id}`;

const fetchBlob = async (store, message, attachment, audit) => {
  const key = cacheKey(message, attachment);
  if (!audit && cache.has(key)) return cache.get(key);

  const blob = await store.fetchAttachment(message, attachment, { audit });
  if (!audit) {
    cache.set(key, blob);
    if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
  }
  return blob;
};

export const clearAttachmentCache = () => cache.clear();

export const useAttachmentFile = ({ message, attachment, audit = false }) => {
  const store = useInternalChatStore();
  const url = ref('');
  const isLoading = ref(false);
  const hasError = ref(false);

  const load = async () => {
    if (url.value) return url.value;
    if (isLoading.value) return '';
    isLoading.value = true;
    hasError.value = false;
    try {
      const blob = await fetchBlob(store, message, attachment, audit);
      url.value = URL.createObjectURL(blob);
    } catch {
      hasError.value = true;
    } finally {
      isLoading.value = false;
    }
    return url.value;
  };

  // Downloads the file straight to the disk: the server gives a short-lived link and the browser saves it
  // as it arrives, so the file never has to fit in memory.
  const download = async () => {
    if (isLoading.value) return;
    isLoading.value = true;
    hasError.value = false;
    try {
      const href = await store.requestFileLink(message, attachment, { audit });
      const link = document.createElement('a');
      link.href = href;
      link.download = attachment.filename;
      document.body.append(link);
      link.click();
      link.remove();
    } catch {
      hasError.value = true;
    } finally {
      isLoading.value = false;
    }
  };

  onBeforeUnmount(() => {
    if (url.value) URL.revokeObjectURL(url.value);
  });

  return { url, isLoading, hasError, load, download };
};
