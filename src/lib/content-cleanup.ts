function stripTagsAndMarkdown(input: string): string {
  return input
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[`*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeComparisonText(input: string | null | undefined): string {
  return stripTagsAndMarkdown(String(input ?? ""))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface RelatedCandidate {
  id: string;
  slug: string;
  title: string;
}

/**
 * Exclude the active article (by id, slug, and normalized title) and deduplicate
 * remaining related candidates so the active post or a duplicate never appears.
 */
export function filterUniqueRelatedPosts<T extends RelatedCandidate>(
  candidates: readonly T[],
  current: { id?: string | null; slug?: string | null; title?: string | null },
  limit = 3,
): T[] {
  const seenIds = new Set<string>(current.id ? [current.id] : []);
  const seenSlugs = new Set<string>(current.slug ? [current.slug] : []);
  const normCurrentTitle = normalizeComparisonText(current.title);
  const seenTitles = new Set<string>(normCurrentTitle ? [normCurrentTitle] : []);

  const result: T[] = [];
  for (const item of candidates) {
    const normTitle = normalizeComparisonText(item.title);
    if (seenIds.has(item.id)) continue;
    if (item.slug && seenSlugs.has(item.slug)) continue;
    if (normTitle && seenTitles.has(normTitle)) continue;
    seenIds.add(item.id);
    if (item.slug) seenSlugs.add(item.slug);
    if (normTitle) seenTitles.add(normTitle);
    result.push(item);
    if (result.length >= limit) break;
  }
  return result;
}

function isMatchingHeading(candidate: string, title: string): boolean {
  const normCandidate = normalizeComparisonText(candidate);
  const normTitle = normalizeComparisonText(title);
  if (!normCandidate || !normTitle) return false;
  if (normCandidate === normTitle) return true;
  if (
    normCandidate.length >= 12 &&
    (normTitle.includes(normCandidate) || normCandidate.includes(normTitle))
  ) {
    return true;
  }

  const candWords = normCandidate.split(" ").filter(Boolean);
  const titleWords = new Set(normTitle.split(" ").filter(Boolean));
  if (candWords.length === 0 || titleWords.size === 0) return false;
  const overlap = candWords.filter((w) => titleWords.has(w)).length;
  return overlap / Math.max(candWords.length, titleWords.size) >= 0.7;
}

function isMatchingIntro(candidate: string, excerpt: string | null | undefined): boolean {
  const normCandidate = normalizeComparisonText(candidate);
  const normExcerpt = normalizeComparisonText(excerpt);
  if (!normCandidate || normExcerpt.length < 15) return false;
  if (normCandidate === normExcerpt) return true;
  return (
    normCandidate.length >= 20 &&
    (normCandidate.includes(normExcerpt) || normExcerpt.includes(normCandidate))
  );
}

/**
 * Remove duplicate leading H1 title (Markdown `# Title` or HTML `<h1>Title</h1>`)
 * and optional immediately following duplicate subtitle/excerpt block from the
 * article body since the page hero header already renders the article title and
 * excerpt above the cover image / overview card.
 */
export function stripLeadingTitleAndIntro(
  content: string,
  title: string,
  excerpt?: string | null,
): string {
  if (!content) return "";
  let body = content.replace(/^\uFEFF/, "").trimStart();
  let strippedTitle = false;

  const htmlH1 = body.match(/^<h1\b[^>]*>([\s\S]*?)<\/h1>\s*(?:\n+)?/i);
  if (htmlH1 && (isMatchingHeading(htmlH1[1], title) || !title.trim())) {
    body = body.slice(htmlH1[0].length).trimStart();
    strippedTitle = true;
  } else {
    const mdH1 = body.match(/^#[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*(?:\n+|$)/);
    if (mdH1 && (isMatchingHeading(mdH1[1], title) || !title.trim())) {
      body = body.slice(mdH1[0].length).trimStart();
      strippedTitle = true;
    }
  }

  if (strippedTitle && excerpt) {
    const htmlNext = body.match(/^<(p|h2|blockquote)\b[^>]*>([\s\S]*?)<\/\1>\s*(?:\n+)?/i);
    if (htmlNext && isMatchingIntro(htmlNext[2], excerpt)) {
      body = body.slice(htmlNext[0].length).trimStart();
      return body;
    }

    const mdSubtitle = body.match(/^##[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*(?:\n+|$)/);
    if (mdSubtitle && isMatchingIntro(mdSubtitle[1], excerpt)) {
      body = body.slice(mdSubtitle[0].length).trimStart();
      return body;
    }

    const mdParagraph = body.match(/^([^\n#<>].+?)(?:\n{2,}|\n*$)/);
    if (mdParagraph && isMatchingIntro(mdParagraph[1], excerpt)) {
      body = body.slice(mdParagraph[0].length).trimStart();
    }
  }

  return body;
}

/**
 * Returns true when an edge-cached post row (D1) is at least as fresh as the
 * authoritative Supabase row (within a 1-second timestamp tolerance).
 */
export function isEdgePostFresh(
  edgeUpdatedAt: string | null | undefined,
  liveUpdatedAt: string | null | undefined,
): boolean {
  if (!liveUpdatedAt) return true;
  if (!edgeUpdatedAt) return false;
  const edgeMs = Date.parse(edgeUpdatedAt);
  const liveMs = Date.parse(liveUpdatedAt);
  if (!Number.isFinite(liveMs)) return true;
  if (!Number.isFinite(edgeMs)) return false;
  return edgeMs + 1000 >= liveMs;
}
