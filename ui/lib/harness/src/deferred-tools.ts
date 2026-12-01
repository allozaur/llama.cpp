import type { Message, Tool, ToolDefinition, ToolProvider, ToolResult } from "./types.js";

/** The tool the model loads other tools with. */
export const LOAD_TOOLS_NAME = "load_tools";

/** The argument of `load_tools`: the names of the tools to load. */
export const LOAD_TOOLS_NAMES_ARG = "names";

/** A tool's line in the catalog keeps this much of its description. */
const CATALOG_SUMMARY_MAX_CHARS = 140;

/** With fewer tools than this, loading them on demand saves nothing: they are all given at once. */
export const DEFAULT_DEFER_MIN_TOOLS = 4;

const CATALOG_INTRO =
  "Load tools before you use them. The tools listed here are available in this conversation, but their definitions " +
  "are not loaded yet. Call this with the names of every tool you expect to need for the task; they are callable " +
  "from your next step, and stay loaded. Load several at once rather than one at a time.";

export interface DeferToolsOptions {
  /** The conversation so far: tools it loaded or called before stay loaded. */
  history?: Message[];
  /** The group a tool is listed under in the catalog, e.g. the server it comes from. */
  groupOf?: (tool: Tool) => string | undefined;
  /** With fewer tools than this, nothing is deferred. Default: DEFAULT_DEFER_MIN_TOOLS. */
  minTools?: number;
}

export interface DeferredTools extends ToolProvider {
  /** The `load_tools` definition with the catalog of every tool; null when nothing is deferred. */
  readonly catalog: ToolDefinition | null;
  /** Names of the tools whose definitions the model is given, in the order they were loaded. */
  loaded(): string[];
}

/** One line of a description: its first sentence or line, cut to a length a catalog can afford. */
function summarize(description: string | undefined): string {
  const firstLine = (description ?? "").trim().split(/\n|(?<=[.!?])\s/)[0] ?? "";

  return firstLine.length > CATALOG_SUMMARY_MAX_CHARS
    ? `${firstLine.slice(0, CATALOG_SUMMARY_MAX_CHARS - 1).trimEnd()}…`
    : firstLine;
}

function namesArgument(call: { function: { arguments: string } }): string[] {
  try {
    const names = (JSON.parse(call.function.arguments || "{}") as Record<string, unknown>)[
      LOAD_TOOLS_NAMES_ARG
    ];

    return Array.isArray(names) ? names.filter((name): name is string => typeof name === "string") : [];
  } catch {
    return [];
  }
}

/**
 * The tools a conversation has loaded so far, in order: those it asked `load_tools` for and those it called. Only
 * names among `known` count, so a tool that is gone since is not carried along.
 */
export function loadedToolNames(history: Message[], known: Iterable<string>): string[] {
  const knownNames = new Set(known);
  const loaded = new Set<string>();

  for (const message of history) {
    if (message.role !== "assistant" || !message.tool_calls) continue;

    for (const call of message.tool_calls) {
      const names =
        call.function.name === LOAD_TOOLS_NAME ? namesArgument(call) : [call.function.name];

      for (const name of names) if (knownNames.has(name)) loaded.add(name);
    }
  }

  return [...loaded];
}

function catalogDefinition(tools: Tool[], groupOf: DeferToolsOptions["groupOf"]): ToolDefinition {
  const groups = new Map<string, string[]>();

  for (const tool of tools) {
    const { description, name } = tool.definition.function;
    const group = groupOf?.(tool) ?? "";
    const summary = summarize(description);

    groups.set(group, [...(groups.get(group) ?? []), summary ? `- ${name}: ${summary}` : `- ${name}`]);
  }

  const catalog = [...groups]
    .map(([group, lines]) => (group ? `${group}:\n${lines.join("\n")}` : lines.join("\n")))
    .join("\n\n");

  return {
    function: {
      description: `${CATALOG_INTRO}\n\nAvailable tools:\n\n${catalog}`,
      name: LOAD_TOOLS_NAME,
      parameters: {
        properties: {
          [LOAD_TOOLS_NAMES_ARG]: {
            description: "Names of the tools to load.",
            items: { enum: tools.map((tool) => tool.definition.function.name), type: "string" },
            type: "array",
          },
        },
        required: [LOAD_TOOLS_NAMES_ARG],
        type: "object",
      },
    },
    type: "function",
  };
}

/**
 * Give the model its tools on demand: it starts with one tool, `load_tools`, whose description lists every tool by
 * name with a line about it, and gets a tool's full definition only once it asks for it. A conversation with many
 * tools then opens with a short catalog rather than every schema.
 *
 * The catalog never changes as tools load, and loaded tools are appended after it in the order they were loaded, so
 * the start of the prompt stays the same from turn to turn. What a conversation loaded is read back from its
 * history, so nothing is stored.
 */
export function deferTools(tools: Tool[], options: DeferToolsOptions = {}): DeferredTools {
  const { groupOf, history = [], minTools = DEFAULT_DEFER_MIN_TOOLS } = options;

  if (tools.length < minTools) {
    return {
      catalog: null,
      loaded: () => tools.map((tool) => tool.definition.function.name),
      tools: () => tools,
    };
  }

  const byName = new Map(tools.map((tool) => [tool.definition.function.name, tool]));
  const loaded = new Set(loadedToolNames(history, byName.keys()));
  const catalog = catalogDefinition(tools, groupOf);

  const load = (names: string[]): ToolResult => {
    const added: string[] = [];
    const already: string[] = [];
    const unknown: string[] = [];

    for (const name of new Set(names)) {
      if (!byName.has(name)) unknown.push(name);
      else if (loaded.has(name)) already.push(name);
      else {
        loaded.add(name);
        added.push(name);
      }
    }

    const lines = [
      added.length > 0 && `Loaded: ${added.join(", ")}. You can call them now.`,
      already.length > 0 && `Already loaded: ${already.join(", ")}.`,
      unknown.length > 0 && `Unknown tools: ${unknown.join(", ")}. Use names from the catalog.`,
    ].filter(Boolean);

    return {
      content: lines.join("\n") || "No tool names given.",
      isError: added.length === 0 && already.length === 0,
    };
  };

  const loader: Tool = {
    definition: catalog,
    execute: async (call) => load(namesArgument(call)),
  };

  return {
    catalog,
    loaded: () => [...loaded],
    // a model that calls a listed tool without loading it still gets it run, and loaded from then
    // on: a small model that skips the loading step keeps working
    resolve: (name) => {
      const tool = byName.get(name);

      if (tool) loaded.add(name);

      return tool;
    },
    tools: () => [loader, ...[...loaded].map((name) => byName.get(name)!)],
  };
}
