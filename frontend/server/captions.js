const MAX_CAPTIONS = 500_000;
const VIDEO_ID = /^[\w-]{11}$/;
const CLOCK = "\\d{1,}:\\d{2}(?::\\d{2})?(?:[.,]\\d{1,3})?";
const CUE = new RegExp(`^(${CLOCK})\\s+-->\\s+${CLOCK}(?:\\s.*)?$`);
const STAMP = new RegExp(`^\\[?(${CLOCK})\\]?\\s*(.*)$`);

export function videoId(input) {
    const value = input.trim();
    if (VIDEO_ID.test(value)) return value;
    try {
        const url = new URL(value.includes("://") ? value : "https://" + value);
        const path = url.pathname.split("/").filter(Boolean);
        const host = url.hostname.replace(/^www\./, "");
        const candidate = host === "youtu.be" ? path[0]
            : host === "youtube.com" || host.endsWith(".youtube.com")
                ? url.searchParams.get("v") || (["shorts", "embed", "live", "v"].includes(path[0]) && path[1])
                : null;
        if (candidate && VIDEO_ID.test(candidate)) return candidate;
    } catch {
        // Report the same validation error for a malformed URL.
    }
    throw new Error("Paste a valid YouTube link or 11-character video ID.");
}

function seconds(stamp) {
    return stamp.replace(",", ".").split(":").reduce((total, field) => total * 60 + Number(field), 0);
}

function cleanText(text) {
    return text.replace(/<[^>]+>/g, "")
        .replace(/&(amp|quot|apos|lt|gt|nbsp|#39);/g, (_, code) => ({
            amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " ", "#39": "'",
        })[code])
        .replace(/\s+/g, " ").trim();
}

export function parseCaptions(content) {
    const lines = content.replace(/^\uFEFF/, "").split(/\r?\n/);
    const cues = [];
    for (let index = 0; index < lines.length; index++) {
        const line = lines[index].trim();
        const cue = line.match(CUE);
        const stamp = line.match(STAMP);
        if (cue) {
            const text = [];
            while (lines[index + 1]?.trim() && !CUE.test(lines[index + 1].trim())) {
                text.push(lines[++index]);
            }
            cues.push({ start: seconds(cue[1]), text: cleanText(text.join(" ")) });
        } else if (stamp) {
            const text = stamp[2] || lines[++index] || "";
            cues.push({ start: seconds(stamp[1]), text: cleanText(text) });
        }
    }
    if (cues.length) return cues.filter(cue => cue.text && Number.isFinite(cue.start));
    if (content.startsWith("WEBVTT") || content.includes("-->")) return [];
    const paragraphs = cleanText(content).match(/.{1,450}(?:\s|$)|\S+/gu) || [];
    return paragraphs.map(text => ({ start: null, text: text.trim() }));
}

export function chunkCaptions(cues) {
    const chunks = [];
    for (const cue of cues) {
        const last = chunks.at(-1);
        if (last && cue.text === last.lastCue) continue;
        if (!last || cue.start === null || cue.start - last.start >= 40 || last.text.length + cue.text.length > 750) {
            chunks.push({ start: cue.start, text: cue.text, lastCue: cue.text });
        } else {
            last.text += " " + cue.text;
            last.lastCue = cue.text;
        }
    }
    return chunks.map(({ start, text }) => ({ start, text }));
}

async function fetchText(url, type, maxSize = MAX_CAPTIONS) {
    const response = await fetch(url, {
        headers: { Accept: type, "Accept-Language": "en-US", "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(7000),
    });
    if (!response.ok || !type.split(", ").some(value => response.headers.get("content-type")?.includes(value))) {
        throw new Error("Unexpected caption response.");
    }
    if (Number(response.headers.get("content-length")) > maxSize) throw new Error("Caption response too large.");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let size = 0;
    let content = "";
    try {
        while (true) {
            const { value, done } = await reader.read();
            if (done) return content + decoder.decode();
            size += value.length;
            if (size > maxSize) throw new Error("Caption response too large.");
            content += decoder.decode(value, { stream: true });
        }
    } finally {
        await reader.cancel().catch(() => {});
    }
}

async function youtubeCaptions(id) {
    const html = await fetchText(`https://www.youtube.com/watch?v=${id}`, "text/html", 4_500_000);
    const match = html.match(/"captionTracks":(\[.*?\]),"[^"]+"/s);
    const tracks = match ? JSON.parse(match[1]) : [];
    const track = tracks.find(item => item.languageCode === "en" && item.kind !== "asr")
        || tracks.find(item => item.languageCode === "en") || tracks[0];
    if (!track?.baseUrl) throw new Error("YouTube captions unavailable.");
    const url = new URL(track.baseUrl);
    if (url.origin !== "https://www.youtube.com" || url.pathname !== "/api/timedtext") {
        throw new Error("Unsupported YouTube caption URL.");
    }
    url.searchParams.set("fmt", "vtt");
    return parseCaptions(await fetchText(url, "text/vtt, text/plain, application/octet-stream"));
}

async function hostedCaptions(id) {
    const url = new URL("https://api.supadata.ai/v1/transcript");
    url.searchParams.set("url", `https://www.youtube.com/watch?v=${id}`);
    url.searchParams.set("mode", "native");
    const response = await fetch(url, {
        headers: { "x-api-key": process.env.SUPADATA_API_KEY },
        signal: AbortSignal.timeout(8000),
    });
    if (response.status !== 200) throw new Error("Hosted caption lookup failed.");
    const { content } = await response.json();
    if (!Array.isArray(content)) throw new Error("Hosted caption data was invalid.");
    return content.filter(cue => typeof cue.text === "string" && Number.isFinite(cue.offset))
        .map(cue => ({ text: cleanText(cue.text), start: cue.offset / 1000 }));
}

export async function loadCaptions(id, uploaded) {
    if (typeof uploaded === "string") {
        if (uploaded.length > MAX_CAPTIONS) throw new Error("Caption files must be 500 KB or smaller.");
        const cues = parseCaptions(uploaded.trim());
        if (!cues.length) throw new Error("No readable captions were found.");
        return chunkCaptions(cues);
    }
    try {
        let cues;
        try {
            cues = await youtubeCaptions(id);
            if (!cues.length) throw new Error("Empty captions.");
        } catch (error) {
            if (!process.env.SUPADATA_API_KEY) throw error;
            cues = await hostedCaptions(id);
        }
        const chunks = chunkCaptions(cues);
        if (!chunks.length) throw new Error("Empty captions.");
        return chunks;
    } catch {
        throw new Error("YouTube captions could not be fetched. Attach a VTT, SRT, or TXT file, or paste captions from YouTube’s Show transcript panel.");
    }
}

export async function videoTitle(id) {
    try {
        const url = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
        const response = await fetch(`https://www.youtube.com/oembed?url=${url}&format=json`, { signal: AbortSignal.timeout(4000) });
        if (response.ok) return (await response.json()).title || `Video ${id}`;
    } catch {
        // Caption uploads still work if video metadata is unavailable.
    }
    return `Video ${id}`;
}
