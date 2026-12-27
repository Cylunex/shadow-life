// The effect owns both the request and its blob URL, including while response.blob() is pending.
export function loadAssetUrl(
  path: string,
  headers: HeadersInit,
  ready: (url: string, type: string) => void,
  failed: (status?: number) => void,
) {
  const controller = new AbortController();
  let url: string | undefined;
  void fetch(path, { headers, signal: controller.signal })
    .then(async (response) => {
      if (controller.signal.aborted) return;
      if (!response.ok) return failed(response.status);
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      ready(url, blob.type);
    })
    .catch(() => {
      if (!controller.signal.aborted) failed();
    });
  return () => {
    controller.abort();
    if (url) URL.revokeObjectURL(url);
  };
}
