import type { Publisher } from "~/types/publisher";
import { snFetch } from "~~/server/utils/sn-api";
import { renderMarkdown, withSoftBreaks } from "~~/server/utils/markdown";

export default defineEventHandler(async (event) => {
  const name = getRouterParam(event, "name");
  if (!name) {
    throw createError({ statusCode: 400, statusMessage: "Missing publisher name" });
  }

  const publisher = await snFetch<Publisher>(
    event,
    `/sphere/publishers/${encodeURIComponent(name)}`,
  );
  const bioHtml = publisher.bio
    ? await renderMarkdown(withSoftBreaks(publisher.bio))
    : "";

  return { ...publisher, bioHtml };
});
