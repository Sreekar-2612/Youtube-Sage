import assert from "node:assert/strict";
import test from "node:test";
import { handler } from "../api/sage.js";
import { chunkCaptions, parseCaptions, videoId } from "./captions.js";

const ID = "SC2eSujzrUY";

function request(route, payload) {
    const url = `https://app.example/api/sage?route=${encodeURIComponent(route)}`;
    return handler(new Request(url, payload ? { method: "POST", body: JSON.stringify(payload) } : {}));
}

test("parses YouTube links, VTT, and copied transcript timestamps", () => {
    assert.equal(videoId(`https://youtu.be/${ID}?si=sample`), ID);
    assert.throws(() => videoId(`https://example.com/watch?v=${ID}`));
    const vtt = parseCaptions("WEBVTT\n\n00:12.000 --> 00:16.000\nExample sentence.");
    assert.deepEqual(vtt, [{ text: "Example sentence.", start: 12 }]);
    assert.deepEqual(chunkCaptions(parseCaptions("1:08\nFirst idea.\n1:55\nSecond idea.")), [
        { start: 68, text: "First idea." }, { start: 115, text: "Second idea." },
    ]);
});

test("loads captions and answers a follow-up without a persistent server", async t => {
    t.mock.method(globalThis, "fetch", async () => Response.json({ title: "Science class" }));
    assert.deepEqual(await (await request("health")).json(), { status: "ok" });
    assert.deepEqual((await (await request("config")).json()).enabled_providers, ["gateway"]);
    const load = await request("session/load", {
        video_url: `https://youtu.be/${ID}`,
        captions: "0:15\nA prism separates visible light into a spectrum.\n1:30\nThe experiment uses a narrow slit.",
    });
    assert.equal(load.status, 200);
    const session = await load.json();
    assert.equal(session.num_chunks, 2);
    const payload = {
        video_id: session.video_id, chunks: session.chunks, model_name: "caption-search",
        question: "What does the prism do?", history: [],
    };
    const chat = await request("chat/stream", payload);
    const body = await chat.text();
    assert.match(body, /Caption search results/);
    assert.match(body, /\[00:15\].*spectrum/);
    assert.match(body, /data: \[DONE\]/);
    assert.doesNotMatch(body, /AI is temporarily unavailable/);
    assert.equal((await request("chat", { ...payload, chunks: [] })).status, 400);
});

test("streams gateway tokens when the model is available", async t => {
    t.mock.method(globalThis, "fetch", async () => new Response(
        'data: {"choices":[{"delta":{"content":"Light separates. [00:15]"}}]}\n\ndata: [DONE]\n\n',
    ));
    const saved = process.env.AI_GATEWAY_API_KEY;
    process.env.AI_GATEWAY_API_KEY = "test-token";
    try {
        const response = await request("chat/stream", {
            video_id: ID, chunks: [{ start: 15, text: "A prism separates light." }],
            question: "What does the prism do?", history: [],
        });
        const body = await response.text();
        assert.match(body, /Light separates/);
        assert.match(body, /data: \[DONE\]/);
        assert.doesNotMatch(body, /Caption search results/);
    } finally {
        if (saved === undefined) delete process.env.AI_GATEWAY_API_KEY;
        else process.env.AI_GATEWAY_API_KEY = saved;
    }
});

test("opens the video and requests captions when automatic lookup is blocked", async t => {
    t.mock.method(globalThis, "fetch", async () => Response.json({ title: "Science class" }));
    const response = await request("session/load", { video_url: ID });
    const session = await response.json();
    assert.equal(response.status, 200);
    assert.equal(session.video_id, ID);
    assert.equal(session.num_chunks, 0);
    assert.match(session.caption_error, /Attach a VTT/);
});
