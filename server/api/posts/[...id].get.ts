import type { Post } from "~/types/post";
import { snFetch } from "~~/server/utils/sn-api";
import { getSolarToken } from "~~/server/utils/solarProfile";
import { isPublisherName } from "~/constants/publishers";
import {
  renderArticleMarkdown,
  renderMarkdown,
  withSoftBreaks,
} from "~~/server/utils/markdown";

const LOCKED_PUBLISHERS = new Set(["littlesheepuwu"]);
const POST_CACHE_TTL_MS = 60_000;
const POST_CACHE_MAX = 200;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const publicPostCache = new Map<string, CacheEntry<Post>>();
const publicNavCache = new Map<string, CacheEntry<Post | null>>();

function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | undefined {
  const entry = map.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    map.delete(key);
    return undefined;
  }
  return entry.value;
}

function setCached<T>(map: Map<string, CacheEntry<T>>, key: string, value: T) {
  if (map.size >= POST_CACHE_MAX) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, { value, expiresAt: Date.now() + POST_CACHE_TTL_MS });
}

function isUuid(str: string): boolean {
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(str);
}

async function enrichPostWithMarkdown(post: Post): Promise<Post> {
  if (post.type === 0) {
    const [renderedContent, renderedDescription] = await Promise.all([
      post.content ? renderMarkdown(withSoftBreaks(post.content)) : "",
      post.description ? renderMarkdown(withSoftBreaks(post.description)) : "",
    ]);
    return {
      ...post,
      renderedContent,
      renderedDescription,
    };
  }

  const { html, toc } = await renderArticleMarkdown(post.content || "");
  return {
    ...post,
    renderedContent: html,
    toc,
  };
}

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id");
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: "Missing post id" });
  }

  const segments = id.split("/");
  const lastSegment = segments.at(-1)!;

  if (lastSegment === "prev" || lastSegment === "next") {
    const postPath = segments.slice(0, -1).join("/");
    const pathSegments = postPath.split("/");
    const pathLastSegment = pathSegments.at(-1)!;
    const postId = isUuid(pathLastSegment) ? pathLastSegment : postPath;
    return await getNavigationPost(event, postId, lastSegment);
  }

  const session = event.context.session;
  const postId = isUuid(lastSegment) ? lastSegment : id;

  if (!session) {
    const cached = getCached(publicPostCache, postId);
    if (cached) return cached;
  }

  const token = session ? await getSolarToken(session.user.id) : null;

  const post = await snFetch<Post>(event, `/sphere/posts/${postId}`, {
    token: token ?? undefined,
  });

  if (
    post?.publisher?.name &&
    LOCKED_PUBLISHERS.has(post.publisher.name) &&
    !session
  ) {
    throw createError({
      statusCode: 401,
      message: "Unauthorized: this post requires authentication",
    });
  }

  const enriched = await enrichPostWithMarkdown(post);

  if (!session && (!post?.publisher?.name || !LOCKED_PUBLISHERS.has(post.publisher.name))) {
    setCached(publicPostCache, postId, enriched);
  }

  return enriched;
});

async function getNavigationPost(
  event: Parameters<typeof getQuery>[0],
  id: string,
  direction: "prev" | "next",
) {
  const query = getQuery(event);
  const pubParam = typeof query.pub === "string" ? query.pub : undefined;
  const typeParam = query.type !== undefined ? Number(query.type) : undefined;
  const publishedAtParam =
    typeof query.publishedAt === "string" ? query.publishedAt : undefined;

  const session = event.context.session;
  const navCacheKey = `${id}:${direction}:${pubParam ?? ""}:${typeParam ?? ""}:${publishedAtParam ?? ""}`;

  if (!session) {
    const cached = getCached(publicNavCache, navCacheKey);
    if (cached !== undefined) return cached;
  }

  const token = session ? await getSolarToken(session.user.id) : null;

  let publishedAt = publishedAtParam;
  let pub = pubParam && isPublisherName(pubParam) ? pubParam : undefined;
  let type = typeParam;

  if (!publishedAt || !pub || type === undefined) {
    const cachedPost = !session ? getCached(publicPostCache, id) : undefined;
    const currentPost =
      cachedPost ??
      (await snFetch<Post>(event, `/sphere/posts/${id}`, {
        token: token ?? undefined,
      }));

    if (!currentPost?.publishedAt || !currentPost?.publisher?.name) {
      return null;
    }

    publishedAt = publishedAt ?? currentPost.publishedAt;
    pub = pub ?? currentPost.publisher.name;
    type = type ?? currentPost.type ?? 1;
  }

  if (LOCKED_PUBLISHERS.has(pub) && !session) {
    throw createError({
      statusCode: 401,
      message: "Unauthorized: this post requires authentication",
    });
  }

  const cleanParams = new URLSearchParams({
    pub,
    type: String(type),
    take: "1",
    offset: "0",
    orderDesc: direction === "prev" ? "true" : "false",
  });

  if (direction === "prev") {
    cleanParams.set("publishedBefore", publishedAt);
  } else {
    cleanParams.set("publishedAfter", publishedAt);
  }

  const result = await snFetch<Post[]>(
    event,
    `/sphere/posts?${cleanParams.toString()}`,
    { token: token ?? undefined },
  );
  const navPost = result[0] || null;

  if (!session && !LOCKED_PUBLISHERS.has(pub)) {
    setCached(publicNavCache, navCacheKey, navPost);
  }

  return navPost;
}
