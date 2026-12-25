import assert from "node:assert/strict";
import test from "node:test";
import { api } from "./api.js";

test("reads caption search events split across browser response chunks", async t => {
    const encoder = new TextEncoder();
    t.mock.method(globalThis, "fetch", async () => new Response(new ReadableStream({
        start(controller) {
            for (const fragment of [
                'data: {"token":"Caption search results:"}\r\n',
                '\r\ndata: {"token":" [00:15]"}\n\ndata: [DO',
                'NE]\n\n',
            ]) {
                controller.enqueue(encoder.encode(fragment));
            }
            controller.close();
        },
    })));
    const updates = [];
    const result = await api.chatStream({ question: "Find an excerpt." }, text => updates.push(text));
    assert.equal(result, "Caption search results: [00:15]");
    assert.deepEqual(updates, ["Caption search results:", "Caption search results: [00:15]"]);
});
