let initPromise: Promise<void> | null = null;

/**
 * Lazily loads and configures `@solsynth/sunkenland` (`sk-*` custom elements)
 * only on pages that actually render a widget, keeping its ~340 KB bundle out
 * of the entry chunk for routes like `/` and `/posts`.
 */
export function loadSunkenland(): Promise<void> {
  if (!import.meta.client) return Promise.resolve();
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const [
      { configure },
      { default: login },
      { default: media },
      { default: post },
      { default: reactions },
      { default: repliesList },
      { default: replyComposer },
    ] = await Promise.all([
      import("@solsynth/sunkenland"),
      import("@solsynth/sunkenland/presets/login.css?url"),
      import("@solsynth/sunkenland/presets/media.css?url"),
      import("@solsynth/sunkenland/presets/post.css?url"),
      import("@solsynth/sunkenland/presets/reactions.css?url"),
      import("@solsynth/sunkenland/presets/replies-list.css?url"),
      import("@solsynth/sunkenland/presets/reply-composer.css?url"),
    ]);

    const { public: config } = useRuntimeConfig();

    configure({
      baseUrl: config.apiBaseUrl,
      css: [repliesList, login, replyComposer, reactions, post, media],
      stickerUrl: "/stickers/{symbol}.webp",
      getAccessToken: async () => {
        try {
          const { token } = await $fetch<{ token: string | null }>(
            "/api/sn/token",
          );
          return token;
        } catch {
          return null;
        }
      },
    });
  })();

  return initPromise;
}

export function useSunkenland() {
  onMounted(() => {
    void loadSunkenland();
  });
}
