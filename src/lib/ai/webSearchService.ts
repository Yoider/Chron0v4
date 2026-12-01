import { GoogleGenAI } from "@google/genai";
import type { WebCitation } from "@/types";

const GEMINI_SEARCH_TIMEOUT_MS = 12_000;
const HTTP_SEARCH_TIMEOUT_MS = 10_000;

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeHttpUrl(rawUrl: string | undefined): {
  url: string;
  domain: string;
} | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    const domain = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    return { url: parsed.toString(), domain };
  } catch {
    return null;
  }
}

function unwrapDuckDuckGoHref(rawHref: string): {
  url: string;
  domain: string;
} | null {
  const cleaned = decodeHtmlEntities(rawHref);
  const full = cleaned.startsWith("//") ? `https:${cleaned}` : cleaned;
  try {
    const parsed = new URL(full);
    const uddg = parsed.searchParams.get("uddg");
    if (uddg) {
      return normalizeHttpUrl(uddg);
    }
    return normalizeHttpUrl(full);
  } catch {
    return null;
  }
}

async function searchWithTavily(
  query: string
): Promise<GroundedWebSearchResult | null> {
  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  if (!tavilyKey) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HTTP_SEARCH_TIMEOUT_MS);

  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        api_key: tavilyKey,
        query,
        search_depth: "basic",
        include_answer: true,
        max_results: 6,
      }),
    });
    if (!res.ok) return null;

    const payload = (await res.json()) as {
      answer?: string;
      results?: Array<{ url?: string; title?: string; content?: string }>;
    };

    const citations: WebCitation[] = [];
    const seen = new Set<string>();
    const snippets: string[] = [];

    for (const item of payload.results ?? []) {
      const normalized = normalizeHttpUrl(item.url);
      if (!normalized || seen.has(normalized.url)) continue;
      seen.add(normalized.url);
      const title = item.title?.trim() || normalized.domain;
      const snippet = item.content?.trim();
      citations.push({
        url: normalized.url,
        domain: normalized.domain,
        title,
        snippet,
      });
      snippets.push(
        `- ${title} (${normalized.domain}): ${snippet?.slice(0, 260) ?? ""}`
      );
    }

    if (citations.length === 0) return null;

    return {
      query,
      answer:
        payload.answer?.trim() ||
        `Resultados encontrados en la web para "${query}":\n${snippets.join("\n")}`,
      searchQueriesUsed: [query],
      citations,
      modelUsed: "tavily-search",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchWithGeminiGrounding(
  query: string,
  focus?: string
): Promise<GroundedWebSearchResult | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const ai = new GoogleGenAI({ apiKey });
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const prompt = focus?.trim()
    ? `Investiga en la web con Google Search sobre: "${query}". Enfoque: ${focus.trim()}.`
    : `Investiga en la web con Google Search sobre: "${query}".`;

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error("GEMINI_TIMEOUT"));
  }, GEMINI_SEARCH_TIMEOUT_MS);

  try {
    const response = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        tools: [{ googleSearch: {} }],
        temperature: 0.2,
        abortSignal: controller.signal,
      },
    });

    const candidate = response.candidates?.[0];
    const grounding = candidate?.groundingMetadata;
    const seen = new Set<string>();
    const citations: WebCitation[] = [];

    for (const chunk of grounding?.groundingChunks ?? []) {
      const normalized = normalizeHttpUrl(chunk.web?.uri);
      if (!normalized || seen.has(normalized.url)) continue;
      seen.add(normalized.url);
      citations.push({
        url: normalized.url,
        domain: normalized.domain,
        title: chunk.web?.title?.trim() || normalized.domain,
      });
    }

    const answer = response.text?.trim() || "";
    if (!answer && citations.length === 0) return null;

    return {
      query,
      answer: answer || "Resultados obtenidos con Google Search Grounding.",
      searchQueriesUsed: grounding?.webSearchQueries ?? [query],
      citations: citations.slice(0, 8),
      modelUsed: `google-search:${model}`,
    };
  } catch {
    // Fast fallback to open search when Free Tier quota/429 blocks googleSearch grounding
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchWithDuckDuckGo(
  query: string
): Promise<GroundedWebSearchResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HTTP_SEARCH_TIMEOUT_MS);

  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; Chron0V4/1.0)",
        "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;

    const html = await res.text();
    const linkMatches = Array.from(
      html.matchAll(
        /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi
      )
    );
    const snippetMatches = Array.from(
      html.matchAll(
        /<(?:a|div)[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/gi
      )
    );

    const citations: WebCitation[] = [];
    const seen = new Set<string>();
    const lines: string[] = [];

    for (let i = 0; i < linkMatches.length && citations.length < 6; i += 1) {
      const rawHref = linkMatches[i]?.[1] ?? "";
      const rawTitle = linkMatches[i]?.[2] ?? "";
      const rawSnippet = snippetMatches[i]?.[1] ?? "";

      const normalized = unwrapDuckDuckGoHref(rawHref);
      if (!normalized || seen.has(normalized.url)) continue;
      seen.add(normalized.url);

      const title = decodeHtmlEntities(rawTitle) || normalized.domain;
      const snippet = decodeHtmlEntities(rawSnippet);

      citations.push({
        url: normalized.url,
        domain: normalized.domain,
        title,
        ...(snippet ? { snippet } : {}),
      });
      lines.push(
        `${citations.length}. **${title}** (${normalized.domain})${
          snippet ? `: ${snippet}` : ""
        }`
      );
    }

    if (citations.length === 0) return null;

    return {
      query,
      answer: `Resultados web encontrados para "${query}":\n${lines.join("\n")}`,
      searchQueriesUsed: [query],
      citations,
      modelUsed: "duckduckgo-web",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchWithWikipedia(
  query: string
): Promise<GroundedWebSearchResult | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HTTP_SEARCH_TIMEOUT_MS);

  try {
    const apiUrl = `https://es.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&format=json&srlimit=5`;
    const res = await fetch(apiUrl, {
      headers: { "User-Agent": "Chron0V4/1.0" },
      signal: controller.signal,
    });
    if (!res.ok) return null;

    const data = (await res.json()) as {
      query?: { search?: Array<{ title: string; snippet?: string }> };
    };
    const items = data.query?.search ?? [];
    if (items.length === 0) return null;

    const citations: WebCitation[] = items.map((item) => ({
      url: `https://es.wikipedia.org/wiki/${encodeURIComponent(
        item.title.replace(/\s+/g, "_")
      )}`,
      domain: "es.wikipedia.org",
      title: `${item.title} — Wikipedia`,
      snippet: item.snippet ? decodeHtmlEntities(item.snippet) : undefined,
    }));

    const summaryLines = citations.map(
      (c, i) => `${i + 1}. **${c.title}**: ${c.snippet ?? ""}`
    );

    return {
      query,
      answer: `Resultados enciclopédicos encontrados para "${query}":\n${summaryLines.join("\n")}`,
      searchQueriesUsed: [query],
      citations,
      modelUsed: "wikipedia-api",
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export interface GroundedWebSearchResult {
  query: string;
  answer: string;
  searchQueriesUsed: string[];
  citations: WebCitation[];
  modelUsed: string;
}

/** Runs multi-tier live web search: Tavily (if configured) -> Gemini Grounding -> DuckDuckGo HTML -> Wikipedia. */
export async function runGroundedWebSearch(
  query: string,
  focus?: string
): Promise<GroundedWebSearchResult> {
  const cleanQuery = query.trim();
  const combinedQuery = focus?.trim()
    ? `${cleanQuery} ${focus.trim()}`
    : cleanQuery;

  const tavilyResult = await searchWithTavily(combinedQuery);
  if (tavilyResult) return tavilyResult;

  const geminiResult = await searchWithGeminiGrounding(cleanQuery, focus);
  if (geminiResult) return geminiResult;

  const ddgResult = await searchWithDuckDuckGo(combinedQuery);
  if (ddgResult) return ddgResult;

  const wikiResult = await searchWithWikipedia(cleanQuery);
  if (wikiResult) return wikiResult;

  throw new Error(
    "No se obtuvieron resultados web disponibles en este momento."
  );
}
