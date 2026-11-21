import type { Post } from "~/types/post";
import {
  PUBLISHERS,
  PUBLISHER_META,
  isPublisherName,
  type PublisherName,
} from "~/constants/publishers";
import { snFetchWithTotal } from "~~/server/utils/sn-api";
import { getSolarToken } from "~~/server/utils/solarProfile";
import { renderMarkdown, withSoftBreaks } from "~~/server/utils/markdown";

const LIST_CACHE_TTL_MS = 60_000;
const LIST_CACHE_MAX = 100;

interface ListCacheEntry {
  value: { posts: Post[]; total: number };
  expiresAt: number;
}

const publicListCache = new Map<string, ListCacheEntry>();

function parsePublishers(value: unknown): PublisherName[] {
  const raw = Array.isArray(value)
    ? value.join(",")
    : typeof value === "string"
      ? value
      : "";
  const names = raw
    .split(",")
    .map((name) => name.trim())
    .filter(isPublisherName);

  return names.length ? [...new Set(names)] : [...PUBLISHERS];
}

export default defineEventHandler(async (event) => {
  const query = getQuery(event);
  const take = Math.min(Number(query.take) || 12, 30);
  const offset = Math.max(Number(query.offset) || 0, 0);
  const pubs = parsePublishers(query.pub);
  const requestedType = Number(query.type);
  const type = requestedType === 0 ? 0 : 1;
  const pinned = query.pinned === "true" || query.pinned === "1";

  const session = event.context.session;

  // Upstream gates restricted publishers per account; a mixed selection simply
  // omits them. Only an all-restricted request is turned away up front.
  if (pubs.every((name) => PUBLISHER_META[name].locked) && !session) {
    throw createError({
      statusCode: 401,
      message: "Unauthorized: this publisher requires authentication",
    });
  }

  const params = new URLSearchParams({
    take: String(take),
    offset: String(offset),
    pub: pubs.join(","),
    replies: "false",
    type: String(type),
    orderDesc: "true",
  });

  if (pinned) params.set("pinned", "true");

  const cacheKey = params.toString();
  if (!session) {
    const cached = publicListCache.get(cacheKey);
    if (cached && Date.now() <= cached.expiresAt) {
      return cached.value;
    }
    if (cached) publicListCache.delete(cacheKey);
  }

  const token = session ? await getSolarToken(session.user.id) : null;

  const result = await snFetchWithTotal<Post[]>(
    event,
    `/sphere/posts?${params.toString()}`,
    { token: token ?? undefined },
  );

  let posts = result.data;

  // Pre-render moment markdown on the server so the timeline never needs client-side Shiki/markdown-it.
  if (type === 0 && posts.length > 0) {
    posts = await Promise.all(
      posts.map(async (post) => {
        const [renderedDescription, renderedContent] = await Promise.all([
          post.description ? renderMarkdown(withSoftBreaks(post.description)) : "",
          post.content ? renderMarkdown(withSoftBreaks(post.content)) : "",
        ]);
        return {
          ...post,
          renderedDescription,
          renderedContent,
        };
      }),
    );
  }

  const payload = {
    posts,
    total: result.total,
  };

  if (!session) {
    if (publicListCache.size >= LIST_CACHE_MAX) {
      const oldest = publicListCache.keys().next().value;
      if (oldest !== undefined) publicListCache.delete(oldest);
    }
    publicListCache.set(cacheKey, {
      value: payload,
      expiresAt: Date.now() + LIST_CACHE_TTL_MS,
    });
  }

  return payload;
});
