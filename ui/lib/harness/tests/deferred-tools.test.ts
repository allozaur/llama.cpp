import { describe, expect, it } from "vitest";
import {
  createHarness,
  deferTools,
  LOAD_TOOLS_NAME,
  loadedToolNames,
  type InferenceClient,
  type InferenceEvent,
  type InferenceRequest,
  type Message,
  type Tool,
} from "../src/index.js";

const USER: Message[] = [{ content: "hi", role: "user" }];
const NAMES = ["read_file", "write_file", "exec_shell_command", "get_datetime", "search_chats"];

function tool(name: string, ran: string[] = []): Tool {
  return {
    definition: {
      function: {
        description: `Does ${name}. A second sentence the catalog leaves out.`,
        name,
        parameters: { properties: {}, type: "object" },
      },
      type: "function",
    },
    execute: async () => {
      ran.push(name);

      return { content: `${name} ran` };
    },
  };
}

function call(name: string, args: unknown = {}, id = "call_0"): InferenceEvent {
  return {
    toolCalls: [{ function: { arguments: JSON.stringify(args), name }, id }],
    type: "tool_calls",
  };
}

function scriptedClient(turns: InferenceEvent[][]) {
  const requests: InferenceRequest[] = [];
  const client: InferenceClient = {
    async *stream(request) {
      requests.push({ ...request, tools: request.tools && [...request.tools] });
      yield* turns[requests.length - 1] ?? [];
    },
  };

  return { client, requests };
}

const namesOf = (request: InferenceRequest) => request.tools?.map((def) => def.function.name);

describe("deferTools", () => {
  it("opens with the catalog alone, and lists every tool by group with one line each", () => {
    const deferred = deferTools(NAMES.map((name) => tool(name)), {
      groupOf: (t) => (t.definition.function.name.includes("file") ? "Computer" : "Browser"),
    });

    expect(deferred.tools().map((t) => t.definition.function.name)).toEqual([LOAD_TOOLS_NAME]);

    const description = deferred.catalog?.function.description ?? "";

    expect(description).toContain("Computer:\n- read_file: Does read_file.\n- write_file: Does write_file.");
    expect(description).toContain("Browser:\n- exec_shell_command: Does exec_shell_command.");
    expect(description).not.toContain("second sentence");
  });

  it("gives every tool at once when there are too few to be worth deferring", () => {
    const deferred = deferTools([tool("a"), tool("b")]);

    expect(deferred.catalog).toBeNull();
    expect(deferred.tools().map((t) => t.definition.function.name)).toEqual(["a", "b"]);
  });

  it("gives the model a tool's definition from the turn after it loaded it", async () => {
    const ran: string[] = [];
    const deferred = deferTools(NAMES.map((name) => tool(name, ran)));
    const { client, requests } = scriptedClient([
      [call(LOAD_TOOLS_NAME, { names: ["read_file", "nope"] })],
      [call("read_file")],
      [{ delta: "done", type: "text" }],
    ]);
    const results: string[] = [];

    for await (const event of createHarness(client).run(USER, deferred)) {
      if (event.type === "tool_result") results.push(event.result.content);
    }

    expect(namesOf(requests[0])).toEqual([LOAD_TOOLS_NAME]);
    expect(namesOf(requests[1])).toEqual([LOAD_TOOLS_NAME, "read_file"]);
    expect(results[0]).toContain("Loaded: read_file");
    expect(results[0]).toContain("Unknown tools: nope");
    expect(ran).toEqual(["read_file"]);
    // the catalog is the same before and after the load, so the prompt's start does not change
    expect(requests[1].tools?.[0]).toEqual(requests[0].tools?.[0]);
  });

  it("runs a tool the model called without loading it, and keeps it loaded", async () => {
    const ran: string[] = [];
    const deferred = deferTools(NAMES.map((name) => tool(name, ran)));
    const { client, requests } = scriptedClient([[call("write_file")], [{ delta: "ok", type: "text" }]]);
    const results: string[] = [];

    for await (const event of createHarness(client).run(USER, deferred)) {
      if (event.type === "tool_result") results.push(event.result.content);
    }

    expect(results).toEqual(["write_file ran"]);
    expect(ran).toEqual(["write_file"]);
    expect(namesOf(requests[1])).toEqual([LOAD_TOOLS_NAME, "write_file"]);
  });

  it("keeps loaded what the conversation loaded or called before, in that order", () => {
    const history: Message[] = [
      ...USER,
      {
        role: "assistant",
        tool_calls: [
          {
            function: { arguments: '{"names":["search_chats","gone"]}', name: LOAD_TOOLS_NAME },
            id: "a",
            type: "function",
          },
        ],
      },
      { content: "Loaded", role: "tool", tool_call_id: "a" },
      {
        role: "assistant",
        tool_calls: [{ function: { arguments: "{}", name: "read_file" }, id: "b", type: "function" }],
      },
    ];

    expect(loadedToolNames(history, NAMES)).toEqual(["search_chats", "read_file"]);
    expect(
      deferTools(NAMES.map((name) => tool(name)), { history }).tools().map((t) => t.definition.function.name),
    ).toEqual([LOAD_TOOLS_NAME, "search_chats", "read_file"]);
  });
});
