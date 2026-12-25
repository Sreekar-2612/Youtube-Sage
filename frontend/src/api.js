const env = import.meta.env || {};
const BASE_URL = (env.VITE_API_URL || (env.DEV ? "http://localhost:8000" : "")).replace(/\/+$/, "");

// Default timeout: 120s for video loading (Render cold start + transcript + vectorstore), 60s for chat
const DEFAULT_TIMEOUT = 120_000;
const CHAT_TIMEOUT = 60_000;

export function providerModels(config, provider) {
    return {
        gateway: config?.gateway_models,
        groq: config?.groq_models,
        huggingface: config?.hf_models,
    }[provider] || {};
}

async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_TIMEOUT) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, { ...options, signal: controller.signal });
        return res;
    } catch (err) {
        if (err.name === "AbortError") {
            throw new Error(
                `Request timed out after ${Math.round(timeoutMs / 1000)}s. The server may be cold-starting — try again in 30s.`
            );
        }
        throw err;
    } finally {
        clearTimeout(timer);
    }
}

async function handle(res) {
    if(!res.ok) {
        const body = await res.json().catch(()=>({}));
        const detail = Array.isArray(body.detail)
            ? body.detail.map(item => item.msg).join(". ")
            : body.detail;
        const error = new Error(detail || "Request failed (" + res.status + ").");
        error.status = res.status;
        throw error;
    }
    return res.json();
}

export const api = {
    getConfig: async () => {
        const config = await fetchWithTimeout(`${BASE_URL}/api/config`, { cache: "no-store" }, 15_000).then(handle);
        if (!config?.groq_models || !config?.hf_models) {
            throw new Error("The server returned an invalid model catalog.");
        }
        return config;
    },

    loadVideo: (video_url, provider, model_name, captions) =>
        fetchWithTimeout(`${BASE_URL}/api/session/load`, {
            method : "POST",
            headers : {"Content-Type": "application/json" },
            body : JSON.stringify({ video_url, provider, model_name, captions }),
        }).then(handle),

    chat: (payload) =>
        fetchWithTimeout(`${BASE_URL}/api/chat`, {
            method : "POST",
            headers : {"Content-Type":"application/json"},
            body: JSON.stringify(payload),
        }, CHAT_TIMEOUT).then(handle),

    clearSession : (session_id) =>
        fetchWithTimeout(`${BASE_URL}/api/session/clear`,{
            method:"POST",
            headers : {"Content-Type":"application/json"},
            body:JSON.stringify({session_id}),
        }).then(handle),

    verifyGoogleToken: (id_token) =>
        fetchWithTimeout(`${BASE_URL}/api/auth/google`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id_token }),
        }).then(handle),

    chatStream: async (payload, onText) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), CHAT_TIMEOUT);
        let reader;
        try {
            const response = await fetch(BASE_URL + "/api/chat/stream", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload),
                signal: controller.signal,
            });
            if (!response.ok) await handle(response);

            reader = response.body.getReader();
            const decoder = new TextDecoder();
            let text = "";
            let buffer = "";

            while (true) {
                const { value, done } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const events = buffer.split(/\r?\n\r?\n/);
                buffer = events.pop();

                for (const event of events) {
                    if (!event.startsWith("data:")) continue;
                    const payload = event.slice(5).trim();
                    if (payload === "[DONE]") {
                        if (!text.trim()) throw new Error("The provider returned an empty answer.");
                        return text;
                    }

                    const message = JSON.parse(payload);
                    if (message.error) {
                        const error = new Error(message.error);
                        error.status = message.status;
                        throw error;
                    }
                    if (message.token) {
                        text += message.token;
                        onText(text);
                    }
                }
            }
            throw new Error("The connection closed before the answer finished. Try again.");
        } catch (error) {
            if (error.name === "AbortError") {
                throw new Error("The answer timed out. Try again.");
            }
            throw error;
        } finally {
            clearTimeout(timer);
            if (reader) await reader.cancel().catch(() => {});
        }
    },
};
