// Vercel Serverless Function: WE례교회(@_we506) & 분당우리교회(@BundangWooriChurch) 최신 설교 자동 연동 API
const WERYE_CHANNEL_ID = "UCINmK9L5wSr22QN8hpj8S_Q";
const WERYE_SUNDAY_PLAYLIST_ID = "PLwv06T11w0Tcn_w2fkX3gNYO1_tL-j4SZ";
const BUNDANG_CHANNEL_ID = "UCBh3Qv-rKu6ZDxEcrio70Hw";
const BUNDANG_PODCAST_RSS = "https://anchor.fm/s/107528688/podcast/rss";

const FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept-Language": "ko-KR,ko;q=0.9,en-US;q=0.8"
};

const BIBLE_BOOKS = [
  "창세기", "출애굽기", "레위기", "민수기", "신명기", "여호수아", "사사기", "룻기",
  "사무엘상", "사무엘하", "열왕기상", "열왕기하", "역대상", "역대하", "에스라", "느헤미야",
  "에스더", "욥기", "시편", "잠언", "전도서", "아가", "이사야", "예레미야애가", "예레미야",
  "에스겔", "다니엘", "호세아", "요엘", "아모스", "오바댜", "요나", "미가", "나훔",
  "하박국", "스바냐", "학개", "스가랴", "말라기",
  "마태복음", "마가복음", "누가복음", "요한복음", "사도행전", "로마서",
  "고린도전서", "고린도후서", "갈라디아서", "에베소서", "빌립보서", "골로새서",
  "데살로니가전서", "데살로니가후서", "디모데전서", "디모데후서", "디도서", "빌레몬서",
  "히브리서", "야고보서", "베드로전서", "베드로후서", "요한일서", "요한이서", "요한삼서",
  "요한1서", "요한2서", "요한3서", "유다서", "요한계시록"
];

const BIBLE_REGEX = new RegExp(
  `(${BIBLE_BOOKS.join("|")})[\\s_]*(\\d+)[\\s_]*(?:장|편)?[\\s_:：]*(\\d+(?:\\s*절)?(?:\\s*[-~∼]\\s*\\d+)?)(?:\\s*절)?`,
  "i"
);

// 네트워크 일시 장애 시에도 빈 화면이 뜨지 않도록 보장하는 검증된 최신 설교 시드
const FALLBACK_SERMONS = {
  werye: [
    {
      videoId: "oKuE1giw1Oo",
      churchKey: "werye",
      churchName: "WE례교회",
      serviceType: "송구영신예배",
      title: "사랑을 나중으로 미루지마라",
      preacher: "장성민 담임목사",
      passageRef: "베드로전서 4:7-10",
      sermonDate: "2026-12-31",
      thumbnailUrl: "https://i.ytimg.com/vi/oKuE1giw1Oo/hqdefault.jpg"
    },
    {
      videoId: "dedMP5bid0Q",
      churchKey: "werye",
      churchName: "WE례교회",
      serviceType: "주일예배",
      title: "억울함을 이기는 믿음의 저력",
      preacher: "장성민 담임목사",
      passageRef: "시편 56:1-13",
      sermonDate: "2026-12-27",
      thumbnailUrl: "https://i.ytimg.com/vi/dedMP5bid0Q/hqdefault.jpg"
    },
    {
      videoId: "GcfVv-E4LGY",
      churchKey: "werye",
      churchName: "WE례교회",
      serviceType: "성탄예배",
      title: "찬양은 나를 넘어서게 한다",
      preacher: "장성민 담임목사",
      passageRef: "누가복음 1:46-55",
      sermonDate: "2026-12-25",
      thumbnailUrl: "https://i.ytimg.com/vi/GcfVv-E4LGY/hqdefault.jpg"
    }
  ],
  bundang: [
    {
      videoId: "LcOrzbCzJWU",
      churchKey: "bundang",
      churchName: "분당우리교회",
      serviceType: "송구영신예배",
      title: "무엇을 바라보고 살 것인지 결정하라",
      preacher: "이찬수 목사",
      passageRef: "시편 90:12-17",
      sermonDate: "2026-12-31",
      thumbnailUrl: "https://i.ytimg.com/vi/LcOrzbCzJWU/hqdefault.jpg",
      audioUrl: "https://anchor.fm/s/107528688/podcast/play/132723538/https%3A%2F%2Fd3ctxlq1ktw2nl.cloudfront.net%2Fstaging%2F2026-11-31%2F53d95fda-e0ec-b421-f56c-dc7517b3e747.mp3"
    },
    {
      videoId: "tEZ87es9c3M",
      churchKey: "bundang",
      churchName: "분당우리교회",
      serviceType: "주일설교",
      title: "허무함이 없는 삶의 지혜",
      preacher: "이찬수 목사",
      passageRef: "시편 90:1-12",
      sermonDate: "2026-12-27",
      thumbnailUrl: "https://i.ytimg.com/vi/tEZ87es9c3M/hqdefault.jpg",
      audioUrl: "https://anchor.fm/s/107528688/podcast/play/132319657/https%3A%2F%2Fd3ctxlq1ktw2nl.cloudfront.net%2Fstaging%2F2026-11-27%2Fc0d0a04d-c2fd-d7ba-2a3b-7773f0395b97.mp3"
    },
    {
      videoId: "sE91F-hgB1g",
      churchKey: "bundang",
      churchName: "분당우리교회",
      serviceType: "주일설교",
      title: "두려움이 나를 끌고 가지 못하도록",
      preacher: "이찬수 목사",
      passageRef: "사무엘상 21:10-15",
      sermonDate: "2026-12-20",
      thumbnailUrl: "https://i.ytimg.com/vi/sE91F-hgB1g/hqdefault.jpg",
      audioUrl: ""
    },
    {
      videoId: "WBhlQXpTyQM",
      churchKey: "bundang",
      churchName: "분당우리교회",
      serviceType: "주일설교",
      title: "민낯을 드러내는 광야",
      preacher: "이찬수 목사",
      passageRef: "사무엘상 21:1-9",
      sermonDate: "2026-12-13",
      thumbnailUrl: "https://i.ytimg.com/vi/WBhlQXpTyQM/hqdefault.jpg",
      audioUrl: ""
    }
  ]
};

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function extractBibleRef(text) {
  const normalized = String(text || "").replace(/_/g, " ");
  const m = normalized.match(BIBLE_REGEX);
  if (!m) return "";
  const book = m[1];
  const chap = m[2];
  const verses = m[3].replace(/절/g, "").replace(/\s+/g, "").replace(/[∼~]/g, "-");
  return `${book} ${chap}:${verses}`;
}

function extractIsoDate(text, publishedIso = "") {
  const s = String(text || "");
  const mIso = s.match(/(202\d)[.\-/](\d{1,2})[.\-/](\d{1,2})/);
  if (mIso) {
    return `${mIso[1]}-${String(mIso[2]).padStart(2, "0")}-${String(mIso[3]).padStart(2, "0")}`;
  }
  const mKor = s.match(/(\d{1,2})월\s*(\d{1,2})일/);
  if (mKor && publishedIso) {
    const pubYear = Number(String(publishedIso).slice(0, 4)) || new Date().getFullYear();
    const pubMonth = Number(String(publishedIso).slice(5, 7)) || 1;
    const mm = Number(mKor[1]);
    const dd = Number(mKor[2]);
    // 1월 1일에 올라온 12월 31일 송구영신예배 연도 보정
    const year = pubMonth === 1 && mm === 12 ? pubYear - 1 : pubYear;
    return `${year}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
  }
  return publishedIso ? String(publishedIso).slice(0, 10) : "";
}

function parseAtomEntries(xmlText) {
  const entries = [];
  const blocks = String(xmlText || "").split("<entry>").slice(1);
  for (const raw of blocks) {
    const entryXml = raw.split("</entry>")[0] || "";
    const vidMatch = entryXml.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
    const titleMatch = entryXml.match(/<title>([\s\S]*?)<\/title>/);
    const pubMatch = entryXml.match(/<published>([^<]+)<\/published>/);
    const descMatch = entryXml.match(/<media:description>([\s\S]*?)<\/media:description>/);
    if (!vidMatch || !titleMatch) continue;
    entries.push({
      videoId: vidMatch[1].trim(),
      rawTitle: decodeXmlEntities(titleMatch[1].trim()),
      published: pubMatch ? pubMatch[1].trim() : "",
      description: descMatch ? decodeXmlEntities(descMatch[1].trim()) : ""
    });
  }
  return entries;
}

function parseWeryeEntry(item, fromSundayPlaylist = false) {
  const rawTitle = item.rawTitle || "";
  const desc = item.description || "";
  const combined = `${rawTitle}\n${desc}`;

  // 찬양, 특송, 발표회, 이야기, 수요기도회, 새벽 등은 제외
  if (/예배\s*찬양|찬양대|특송|발표회|이야기|수요|새벽|유아세례|광고|티저|shorts/i.test(rawTitle)) {
    return null;
  }

  const isSunday =
    fromSundayPlaylist ||
    /주일예배|주일설교/.test(combined);
  const isSpecial =
    /송구영신예배|성탄예배|성탄절|부활주일|맥추감사|추수감사/.test(combined) &&
    (/장성민/.test(combined) || /설교/.test(rawTitle));

  if (!isSunday && !isSpecial) return null;

  let serviceType = "주일예배";
  if (/송구영신/.test(combined)) serviceType = "송구영신예배";
  else if (/성탄/.test(combined)) serviceType = "성탄예배";

  // 제목 정제: "2026-12-27/ 억울함을 이기는 믿음의 저력/ 위례교회(we례교회) / 주일예배"
  const parts = rawTitle
    .split(/[\/｜|]/)
    .map((p) => p.trim())
    .filter(Boolean);

  let cleanTitle = rawTitle;
  const filteredParts = parts.filter(
    (p) =>
      !/^202\d[-./]\d{1,2}[-./]\d{1,2}/.test(p) &&
      !/위례교회|we례교회/i.test(p) &&
      !/^(주일예배|주일설교|성탄예배\s*설교|송구영신예배)$/.test(p) &&
      !/^[가-힣]{2,4}\s*(담임)?목사$/.test(p) &&
      !BIBLE_REGEX.test(p)
  );
  if (filteredParts.length) {
    cleanTitle = filteredParts[0];
  }
  cleanTitle = cleanTitle.replace(/^202\d[-./]\d{1,2}[-./]\d{1,2}\s*/, "").trim();

  let preacher = "장성민 담임목사";
  const prMatch = combined.replace(/_/g, " ").match(/([가-힣]{2,4})\s*(담임)?목사/);
  if (prMatch) {
    preacher = prMatch[1] === "장성민" ? "장성민 담임목사" : `${prMatch[1]} 목사`;
  }

  const passageRef = extractBibleRef(combined);
  const sermonDate = extractIsoDate(`${rawTitle} ${desc}`, item.published);

  return {
    videoId: item.videoId,
    churchKey: "werye",
    churchName: "WE례교회",
    serviceType,
    title: cleanTitle || rawTitle,
    preacher,
    passageRef,
    sermonDate,
    thumbnailUrl: `https://i.ytimg.com/vi/${item.videoId}/hqdefault.jpg`
  };
}

function parseBundangItem({ videoId, rawTitle, published = "", description = "" }) {
  const combined = `${rawTitle}\n${description}`;
  if (!/이찬수/.test(combined)) return null;
  if (/새벽|수요|청년|어머니|찬양|특송|shorts|eng\b|english|japanese|chinese/i.test(rawTitle)) {
    return null;
  }
  if (!/주일설교|송구영신|성탄|부활|감사예배/.test(rawTitle)) {
    return null;
  }

  let serviceType = "주일설교";
  if (/송구영신/.test(rawTitle)) serviceType = "송구영신예배";
  else if (/성탄/.test(rawTitle)) serviceType = "성탄예배";

  const parts = rawTitle
    .split(/[|｜]/)
    .map((p) => p.trim())
    .filter(Boolean);

  const filteredParts = parts.filter(
    (p) =>
      !/^202\d[-./]\d{1,2}[-./]\d{1,2}/.test(p) &&
      !/이찬수\s*목사/.test(p) &&
      !/분당우리교회/.test(p) &&
      !BIBLE_REGEX.test(p)
  );
  const cleanTitle = (filteredParts[0] || rawTitle).trim();
  const passageRef = extractBibleRef(combined);
  const sermonDate = extractIsoDate(rawTitle, published);

  return {
    videoId,
    churchKey: "bundang",
    churchName: "분당우리교회",
    serviceType,
    title: cleanTitle,
    preacher: "이찬수 목사",
    passageRef,
    sermonDate,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
  };
}

async function fetchTextWithTimeout(url, timeoutMs = 6500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: FETCH_HEADERS, signal: ctrl.signal });
    if (!res.ok) return "";
    return await res.text();
  } catch {
    return "";
  } finally {
    clearTimeout(timer);
  }
}

async function fetchBundangSearchItems() {
  const q = encodeURIComponent("이찬수 목사 주일설교");
  const html = await fetchTextWithTimeout(
    `https://www.youtube.com/@BundangWooriChurch/search?query=${q}`,
    6500
  );
  if (!html) return [];
  const m = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  if (!m) return [];

  let data;
  try {
    data = JSON.parse(m[1]);
  } catch {
    return [];
  }

  const found = [];
  function walk(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (node.videoRenderer) {
      const vr = node.videoRenderer;
      const vid = vr.videoId || "";
      const runs = (vr.title && vr.title.runs) || [];
      const rawTitle = runs.map((r) => r.text || "").join("");
      let snippet = "";
      const snips = vr.detailedMetadataSnippets || [];
      for (const s of snips) {
        const sruns = (s.snippetText && s.snippetText.runs) || [];
        snippet += " " + sruns.map((r) => r.text || "").join("");
      }
      if (vid && rawTitle) {
        found.push({ videoId: vid, rawTitle, description: snippet });
      }
    }
    for (const val of Object.values(node)) {
      walk(val);
    }
  }
  walk(data);
  return found;
}

function mergeAndSortSermons(liveList, fallbackList, limit = 8) {
  const byId = new Map();
  // fallback 시드의 본문 장절을 먼저 기억해 두고, 실시간 항목에 본문이 비어 있으면 보충
  const fallbackRefMap = new Map(
    (fallbackList || []).map((s) => [s.videoId, s.passageRef || ""])
  );

  for (const item of liveList || []) {
    if (!item || !item.videoId) continue;
    if (!item.passageRef && fallbackRefMap.get(item.videoId)) {
      item.passageRef = fallbackRefMap.get(item.videoId);
    }
    const prev = byId.get(item.videoId);
    if (!prev || (!prev.passageRef && item.passageRef)) {
      byId.set(item.videoId, item);
    }
  }

  if (byId.size < 3) {
    for (const fb of fallbackList || []) {
      if (!byId.has(fb.videoId)) byId.set(fb.videoId, fb);
    }
  }

  return [...byId.values()]
    .sort((a, b) => String(b.sermonDate || "").localeCompare(String(a.sermonDate || "")))
    .slice(0, limit);
}

function normalizeMatchKey(str) {
  return String(str || "")
    .replace(/\([^)]*\)/g, "")
    .replace(/[^가-힣a-zA-Z0-9]/g, "")
    .toLowerCase();
}

function parsePodcastAudioItems(xmlText) {
  const items = [];
  const blocks = String(xmlText || "").split("<item>").slice(1);
  for (const raw of blocks.slice(0, 30)) {
    const itemXml = raw.split("</item>")[0] || "";
    const titleMatch = itemXml.match(/<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/);
    const encMatch = itemXml.match(/<enclosure[^>]+url="([^"]+)"/i);
    if (!titleMatch || !encMatch) continue;
    const rawTitle = decodeXmlEntities(titleMatch[1].trim());
    const audioUrl = decodeXmlEntities(encMatch[1].trim());
    if (!/^https?:\/\//i.test(audioUrl)) continue;
    const sermonDate = extractIsoDate(rawTitle, "");
    const parts = rawTitle.split("|").map((p) => p.trim()).filter(Boolean);
    const cleanTitle = (parts[1] || parts[0] || rawTitle).replace(/\([^)]*\)/g, "").trim();
    items.push({
      sermonDate,
      titleKey: normalizeMatchKey(cleanTitle),
      audioUrl
    });
  }
  return items;
}

function attachBundangAudioUrls(sermons, podcastItems) {
  if (!Array.isArray(sermons) || !sermons.length) return sermons;
  const byDate = new Map();
  const byTitle = new Map();
  (podcastItems || []).forEach((p) => {
    if (p.sermonDate && !byDate.has(p.sermonDate)) byDate.set(p.sermonDate, p.audioUrl);
    if (p.titleKey && !byTitle.has(p.titleKey)) byTitle.set(p.titleKey, p.audioUrl);
  });

  return sermons.map((s) => {
    const matched =
      (s.sermonDate && byDate.get(s.sermonDate)) ||
      byTitle.get(normalizeMatchKey(s.title)) ||
      s.audioUrl ||
      "";
    return { ...s, audioUrl: matched };
  });
}

module.exports = async function handler(req, res) {
  res.setHeader("Cache-Control", "public, s-maxage=1800, stale-while-revalidate=86400");
  res.setHeader("Content-Type", "application/json; charset=utf-8");

  try {
    const [weryeChXml, weryePlXml, bundangChXml, bundangSearch, bundangPodcastXml] = await Promise.all([
      fetchTextWithTimeout(`https://www.youtube.com/feeds/videos.xml?channel_id=${WERYE_CHANNEL_ID}`),
      fetchTextWithTimeout(`https://www.youtube.com/feeds/videos.xml?playlist_id=${WERYE_SUNDAY_PLAYLIST_ID}`),
      fetchTextWithTimeout(`https://www.youtube.com/feeds/videos.xml?channel_id=${BUNDANG_CHANNEL_ID}`),
      fetchBundangSearchItems(),
      fetchTextWithTimeout(BUNDANG_PODCAST_RSS, 6500)
    ]);

    const weryeLive = [
      ...parseAtomEntries(weryeChXml).map((e) => parseWeryeEntry(e, false)),
      ...parseAtomEntries(weryePlXml).map((e) => parseWeryeEntry(e, true))
    ].filter(Boolean);

    const bundangLive = [
      ...parseAtomEntries(bundangChXml).map((e) => parseBundangItem(e)),
      ...bundangSearch.map((e) => parseBundangItem(e))
    ].filter(Boolean);

    const podcastItems = parsePodcastAudioItems(bundangPodcastXml);
    const werye = mergeAndSortSermons(weryeLive, FALLBACK_SERMONS.werye, 8);
    const bundang = attachBundangAudioUrls(
      mergeAndSortSermons(bundangLive, FALLBACK_SERMONS.bundang, 8),
      podcastItems
    );

    return res.status(200).json({
      ok: true,
      updatedAt: new Date().toISOString(),
      werye,
      bundang
    });
  } catch {
    return res.status(200).json({
      ok: true,
      fallback: true,
      updatedAt: new Date().toISOString(),
      werye: FALLBACK_SERMONS.werye,
      bundang: FALLBACK_SERMONS.bundang
    });
  }
};
