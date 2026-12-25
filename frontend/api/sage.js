import { loadCaptions, videoId, videoTitle } from "../server/captions.js";
import {
    agentAnswer, availableModels, sampleChunks, searchAnswer, SEARCH_MODEL, streamAnswer, timestamp,
} from "../server/answers.js";

const CONFIG = {
    groq_models: {},
    hf_models: {},
    enabled_providers: ["gateway"],
    browser_sessions: true,
};

const NO_CACHE = { "Cache-Control": "no-store" };
const GENERAL_QUESTIONS = ["What can you help me with?", "Explain a topic I’m learning", "Help me plan a study session"];
const VIDEO_QUESTIONS = ["Summarize the main ideas", "What examples does the speaker give?", "Create a study quiz"];

function json(data, status = 200) {
    return Response.json(data, { status, headers: NO_CACHE });
}

async function session(data) {
    if (typeof data.video_url !== "string" || data.video_url.length > 2048) {
        return json({ detail: "A YouTube link is required." }, 400);
    }
    if (data.video_url === "temp-chat") {
        return json({
            session_id: crypto.randomUUID(), video_id: "temp-chat", title: "Temporary Chat",
            chunks: [], num_chunks: 0, suggested_questions: GENERAL_QUESTIONS,
        });
    }
    let id;
    try {
        id = videoId(data.video_url);
    } catch (error) {
        return json({ detail: error.message }, 422);
    }
    const titlePromise = videoTitle(id);
    let chunks;
    try {
        chunks = await loadCaptions(id, data.captions);
    } catch (error) {
        if (typeof data.captions === "string") return json({ detail: error.message }, 422);
        return json({
            session_id: crypto.randomUUID(), video_id: id, title: await titlePromise,
            chunks: [], num_chunks: 0, caption_error: error.message,
        });
    }
    const title = await titlePromise;
    const characters = chunks.reduce((length, chunk) => length + chunk.text.length, 0);
    if (characters > 500_000 || chunks.length > 1000) {
        return json({ detail: "This transcript is too long. Attach a shorter excerpt to inspect it." }, 422);
    }
    const moments = sampleChunks(chunks, 3).map(chunk => {
        const cite = chunk.start === null ? "" : `[${timestamp(chunk.start)}] `;
        const excerpt = chunk.text.length > 170 ? chunk.text.slice(0, 170).replace(/\s+\S*$/, "") + "…" : chunk.text;
        return `- ${cite}${excerpt}`;
    });
    return json({
        session_id: crypto.randomUUID(), video_id: id, title, chunks, num_chunks: chunks.length,
        summary: "**Transcript highlights**\n\n" + moments.join("\n"),
        suggested_questions: VIDEO_QUESTIONS,
    });
}

function chatContext(data) {
    const { question, model_name: model, video_id: video, chunks, history } = data;
    if (typeof question !== "string" || !question.trim() || question.length > 4000) return null;
    if (!Array.isArray(chunks) || chunks.length > 1000 || chunks.some(chunk =>
        !chunk || typeof chunk.text !== "string" || chunk.text.length > 500_000
        || (chunk.start !== null && (!Number.isFinite(chunk.start) || chunk.start < 0))
    )) return null;
    if (chunks.reduce((length, chunk) => length + chunk.text.length, 0) > 500_000) return null;
    const general = video === "temp-chat";
    if (!general && !chunks.length) return null;
    const models = Object.values(availableModels());
    if (model && !models.includes(model)) return null;
    const recent = Array.isArray(history) ? history.slice(-6)
        .filter(turn => ["user", "assistant"].includes(turn?.role) && typeof turn.content === "string")
        .map(turn => ({ role: turn.role, content: turn.content.slice(0, 1200) })) : [];
    return { question: question.trim(), model: model || models[0], general, chunks, history: recent };
}

async function chat(data, stream) {
    const context = chatContext(data);
    if (!context) return json({ detail: "A question and an active video or temporary chat are required." }, 400);
    const searchOnly = context.model === SEARCH_MODEL;
    const fallback = () => searchAnswer(context.chunks, context.question, context.history, !searchOnly);
    if (!stream) {
        if (searchOnly) return json({ answer: fallback(), key_points: [] });
        try {
            return json({ answer: await agentAnswer(context), key_points: [] });
        } catch (error) {
            console.warn(error.message);
            return json({ answer: fallback(), key_points: [] });
        }
    }

    const encoder = new TextEncoder();
    const events = new TransformStream();
    const writer = events.writable.getWriter();
    const write = payload => writer.write(encoder.encode(`data: ${payload}\n\n`));
    void (async () => {
        let emitted = false;
        try {
            if (!searchOnly) {
                try {
                    for await (const token of streamAnswer(context)) {
                        await write(JSON.stringify({ token }));
                        emitted = true;
                    }
                } catch (error) {
                    console.warn(error.message);
                    if (emitted) {
                        await write(JSON.stringify({ token: "\n\n" + fallback() }));
                    }
                }
            }
            if (!emitted) await write(JSON.stringify({ token: fallback() }));
            await write("[DONE]");
        } catch {
            // The browser disconnected before the response finished.
        } finally {
            await writer.close().catch(() => {});
        }
    })();
    return new Response(events.readable, {
        headers: { ...NO_CACHE, "Content-Type": "text/event-stream; charset=utf-8" },
    });
}

export async function handler(request) {
    const url = new URL(request.url);
    const route = url.searchParams.get("route") || url.pathname.replace(/^\/api\//, "");
    if (request.method === "GET") {
        if (route === "health") return json({ status: "ok" });
        if (route === "config") return json({ ...CONFIG, gateway_models: availableModels() });
        return json({ detail: "API endpoint not found." }, 404);
    }
    if (request.method !== "POST") return json({ detail: "Method not allowed." }, 405);
    let data;
    try {
        data = await request.json();
        if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
    } catch {
        return json({ detail: "Request body must contain a JSON object." }, 400);
    }
    if (route === "session/load") return session(data);
    if (route === "session/clear") return json({ status: "cleared" });
    if (route === "chat" || route === "chat/stream") return chat(data, route.endsWith("/stream"));
    return json({ detail: "API endpoint not found." }, 404);
}

export default { fetch: handler };
