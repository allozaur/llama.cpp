import { Globe, Laptop, Server } from '@lucide/svelte';
import { RemoteReach } from '#lib/enums/remote-control.enums.ts';
import { AgentAddKindId } from '#lib/enums/ui.enums.ts';
import type { Component } from 'svelte';

/** Where a chat runs: an environment is a computer that runs llama-server, and the agent works on its files and shell. */
export interface AgentModeUi {
	description: string;
	icon: Component;
	label: string;
	/** Runs in the environment of the app's own llama-server, not in the app alone. */
	server: boolean;
}

/** What the app's own llama-server offers, as the menu of environments lists it. */
export const AGENT_MODES: AgentModeUi[] = [
	{
		description: 'Run the agent on this computer using its tools and working directory.',
		icon: Laptop,
		label: 'Local',
		server: true
	}
];

/** An environment added by pairing link: another computer that runs llama-server, reached over the network. */
export const AGENT_SERVER_ICON = Globe;

export const AGENT_MODE_TITLE = 'Environment';
export const AGENT_MODE_DESCRIPTION = 'The computer, tools and working directory this session uses';

/** Default system prompt instruction setting the session title and summary once, then when the topic drifts. */
export const AGENT_DEFAULT_SYSTEM_PROMPT =
	'Call update_session to set a concise session title and a one-line summary of what the session is about if you have not called it yet in this session, or when the topic drifts away from the title.';

/** What another computer adds, as the Add environment dialog draws it: where the agent and the model run. */
export interface AgentAddKind {
	/** The agent works on the other computer, with its files and shell. */
	agentThere: boolean;
	description: string;
	id: AgentAddKindId;
	label: string;
}

export const AGENT_ADD_KINDS: AgentAddKind[] = [
	{
		agentThere: false,
		description: 'Only models are added. Your current environment stays selected.',
		id: AgentAddKindId.MODELS,
		label: 'Use its models'
	},
	{
		agentThere: true,
		description: 'New sessions run on the other computer with access to its files and shell.',
		id: AgentAddKindId.COMPUTER,
		label: 'Work on it'
	}
];

export const AGENT_ADD_TEXT = {
	AGENT: 'Agent',
	MODEL: 'Model',
	OTHER_COMPUTER: 'Other computer',
	THIS_COMPUTER: 'This computer'
} as const;

/** How long the Add environment dialog shows a computer as connected before it closes. */
export const AGENT_ADD_CONNECTED_MS = 700;

/** The devices of the Add environment drawing. */
export const AGENT_ADD_ICONS = { OTHER: Server, THIS: Laptop } as const;

/** Shown once, when the agent UI first opens. */
export const AGENT_INTRO_TEXT = {
	AGENT: 'Agent',
	CHAT: 'Chat',
	CONTINUE: 'Get started',
	FILES: 'Files',
	LEAD: 'Here, the model reads files and runs commands on this computer. It asks before it runs a tool.',
	LEAD_REMOTE: (host: string) =>
		`Here, the model reads files and runs commands on ${host}. It asks before it runs a tool.`,
	NOTE: 'To work on another computer, or with its models, add it from Environment under the message box.',
	SHELL: 'Shell',
	THIS_COMPUTER: 'This computer',
	TITLE: 'Welcome to Agent mode'
} as const;

/** What comes before the code in a pairing link: `http://host:port/agent#agent-pair=<code>`. */
export const AGENT_PAIR_HASH = '#agent-pair=';

/** Joins a pairing code to where the link opens once paired: `#agent-pair=<code>&to=#/chat/<id>`. */
export const AGENT_PAIR_ROUTE_SEPARATOR = '&';
export const AGENT_PAIR_ROUTE_PARAM = 'to';

/** The folder a new chat from the link works in: `llama agent` adds the one it ran in, `&cwd=<path>`. */
export const AGENT_PAIR_CWD_PARAM = 'cwd';

/** How long a pairing code works: the server keeps it that long. */
export const AGENT_PAIRING_CODE_TTL_MS = 5 * 60 * 1000;

/** A host only its own computer can open: a pairing link for another device needs another one. */
export const LOOPBACK_HOST_REGEX = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/;

/** The pairing link as a QR code: sized by its content, with room for a scan off a screen. */
export const AGENT_PAIRING_QR = { CELL_PX: 5, ERROR_CORRECTION: 'M', TYPE_AUTO: 0 } as const;

export const AGENT_PAIRING_TEXT = {
	ADDRESS_LABEL: 'Address of this computer',
	CODE_COPIED: 'Code copied',
	CODE_LABEL: 'Code',
	COPIED: 'Link copied',
	COPY_CODE: 'Copy code',
	COPY_FAILED: 'Could not copy link',
	COPY_LINK: 'Copy link',
	EXPIRED: 'The code has expired.',
	LINK_LABEL: 'Link',
	LOCAL_ONLY:
		'The agent listens on this computer only. Start the service with --host 127.0.0.1,<Tailscale address> or --host 0.0.0.0 to pair another device.',
	LOCAL_ONLY_PICK: 'Remote access is off. Enable Remote Access to pair another device.',
	NEW_CODE: 'New code',
	QR_ALT: 'Agent pairing QR code'
} as const;

/** The dialog that asks for a pairing code while the agent in use needs one. */
export const AGENT_PAIRING_DIALOG_TEXT = {
	ALLOW_COOKIES: 'Allow cookies for this server to finish pairing.',
	CODE_LABEL: 'Pairing code',
	CODE_PLACEHOLDER: 'Pairing code or link',
	COMMAND: 'llama agent',
	HOW_TO: 'on the server and open the link or paste its code below.',
	PAIR: 'Pair',
	PAIRED_HINT:
		'On a paired browser, open Settings > Remote Control > Pair a device for a code or QR code. For standalone llama-server, restart it for a new terminal link.',
	RESTARTED: 'The server restarted. Pair again to continue.',
	RUN: 'Run',
	STANDALONE_HINT: 'For standalone llama-server, use the link in its terminal.',
	TITLE: (computer: string) => `Pair with ${computer}`,
	TITLE_FALLBACK: 'llama-server',
	USE_CHAT_MODE: 'Use Chat mode'
} as const;

/** The Remote Access row and its Phone / Computer pairing tabs. */
export const PHONE_LINK_TEXT = {
	COMPUTER_HINT:
		'Paste this link into Add environment on the other computer, or open it in a browser to control this workspace.',
	COMPUTER_TAB: 'Computer',
	DESCRIPTION: (host: string) => `Devices paired with ${host} can open and control this session.`,
	FAILED: 'Could not change remote access for this session.',
	HINT: 'Scan with your phone to use this agent there, starting with this chat. The code works once, for 5 minutes.',
	LABEL: 'Open on your phone',
	NETWORK_OFF: 'To connect another device, enable Remote Access in Settings.',
	PHONE_TAB: 'Phone',
	PRIVATE: 'This session is hidden from devices paired with this workspace.',
	SECTION_LABEL: 'Remote Access',
	TARGET_LABEL: 'Device to pair',
	UNAVAILABLE: 'Could not load session access. Check the workspace host.'
} as const;

/** The Environment card's switch that opens a session to paired devices on other computers. */
export const REMOTE_CONTROL_TEXT = {
	BROWSER_HINT:
		'To pair a device over Tailscale, start the service with --host 127.0.0.1,<Tailscale address>, or with --host 0.0.0.0 for every network.',
	DEVICES_EMPTY: 'No device is paired yet.',
	DEVICES_TITLE: 'Paired devices',
	ENABLE_DESCRIPTION_OFF: 'Only this computer can open the agent.',
	ENABLE_DESCRIPTION_ON: 'Paired devices can connect over the selected network.',
	ENABLE_LABEL: 'Remote Access',
	HINT: 'Scan on your phone or another computer to open this session there. The code works once for 5 minutes.',
	LABEL: 'Remote Control',
	LAN_ONLY_DESCRIPTION:
		'Devices on your local network can pair. Others on the network can reach the models.',
	LAN_ONLY_LABEL: 'Local network',
	LAN_SHORT: 'LAN',
	LAN_TAILSCALE_SHORT: 'LAN & TS',
	LAST_SEEN: 'last seen',
	LINKED: 'Linked',
	LOCAL_NETWORK: 'Local network',
	MANAGED: (computer: string) => `Change Remote Access on ${computer}.`,
	OFF: 'Off',
	PAIR_ANOTHER: 'Pair another device',
	PAIR_HINT:
		'Scan on the other device or paste this code into Llama Chat. It works once for 5 minutes.',
	PAIR_TITLE: 'Pair a device',
	PAIRED: 'Paired',
	REACH_TITLE: 'Who can connect',
	REMOVE: 'Remove',
	REMOVE_FAILED: 'Could not remove the device',
	RESTARTING: 'Restarting the service on the new addresses...',
	SHARED_SERVICE_HINT:
		'Another app runs this llama service, so Agent cannot restart it. Change who can connect where it is started, e.g. its --host option.',
	TAILSCALE: 'Tailscale',
	TAILSCALE_OFF:
		'Tailscale is off, so devices cannot pair over it. Turn Tailscale on to see it here; the local network still works.',
	THIS_COMPUTER: 'This computer',
	THIS_DEVICE: 'This device',
	WAITING: 'Waiting for a device',
	WORKSPACE_HINT:
		'Paired devices can control this workspace, including shared sessions, files and shell tools on this computer and its paired environments.'
} as const;

/** Shown on a device connected as a client of another computer's agent, instead of host pairing and management controls. */
export const REMOTE_CLIENT_TEXT = {
	ADDRESS: 'Address',
	CONNECTED: 'Connected',
	CONNECTED_TO: (host: string) => `Connected to ${host}`,
	DISCONNECT: 'Disconnect',
	DISCONNECT_CONFIRM: 'Disconnect',
	DISCONNECT_DESCRIPTION: (host: string) =>
		`Disconnect this device from ${host}? You will need a new pairing link or code from ${host} to connect again.`,
	DISCONNECT_FAILED: 'Could not disconnect this device',
	DISCONNECT_TITLE: 'Disconnect from host',
	HOST: 'Host',
	HOST_MANAGED_HINT: (host: string) => `Manage paired devices on ${host}.`,
	OFFLINE: 'Offline',
	OFFLINE_FROM: (host: string) => `Offline — ${host}`,
	RECONNECT: 'Reconnect',
	RECONNECTING: 'Reconnecting...',
	TITLE: 'Host connection'
} as const;

/** The Agent app's bridge to the page: `webkit.messageHandlers.agentApp`. */
export const AGENT_APP_BRIDGE = 'agentApp';

/** The Agent app for macOS names itself in its web view's UA. */
export const AGENT_APP_UA_REGEX = /\bLlamaAgent\//;

/** Joins the parts of a Remote Control label: a kind and an address, a device and its browser. */
export const REMOTE_CONTROL_LABEL_SEPARATOR = ' - ';

/** A paired device's name, from the browser it paired with: its system, then its browser. */
export const PAIRED_DEVICE_TEXT = {
	AGENT_APP: 'Agent app',
	UNKNOWN: 'Device'
} as const;

export const PAIRED_DEVICE_OS_UA_PATTERNS: readonly [RegExp, string][] = [
	[/iPhone/, 'iPhone'],
	[/iPad/, 'iPad'],
	[/Android/, 'Android'],
	[/Macintosh|Mac OS X/, 'Mac'],
	[/Windows/, 'Windows'],
	[/Linux/, 'Linux']
];

export const PAIRED_DEVICE_BROWSER_UA_PATTERNS: readonly [RegExp, string][] = [
	[/Edg\//, 'Edge'],
	[/Firefox\/|FxiOS/, 'Firefox'],
	[/Chrome\/|CriOS/, 'Chrome'],
	[/Safari\//, 'Safari']
];

/** Tailscale gives each device an address in 100.64.0.0/10. */
export const TAILSCALE_HOST_REGEX = /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./;

/** How often the paired devices are read while a pairing code waits for one. */
export const REMOTE_DEVICES_POLL_MS = 2000;

/** The network exposure choices offered when Remote Access is enabled in the Agent app. */
export const REMOTE_REACH_OPTIONS = [
	{
		description: 'Your devices on Tailscale can pair, wherever they are.',
		label: 'Tailscale',
		short: 'Tailscale',
		value: RemoteReach.TAILSCALE
	},
	{
		description:
			'Devices on your local network and on Tailscale can pair. Others on the network can reach the models.',
		label: 'LAN & Tailscale',
		short: 'LAN & Tailscale',
		value: RemoteReach.NETWORK
	}
] as const;

/** The query parameter a WebSocket carries its token in, as a browser cannot set its headers. */
export const AGENT_TOKEN_PARAM = 'token';
/** Where a server's agent keeps its sessions' socket. */
export const AGENT_SOCKET_PATH = '/agent/ws';
/** Whether this browser is paired with a server's agent. */
export const AGENT_STATUS_PATH = '/agent/status';
/** Trades a pairing code for a cookie, or for a token on another origin. */
export const AGENT_AUTH_PATH = '/agent/auth';
/** Issues a pairing code. */
export const AGENT_SESSION_ACCESS_PATH = '/agent/session-access';
export const AGENT_TOKEN_PATH = '/agent/token';
/** The paired devices; `DELETE <path>/<id>` revokes one. */
export const AGENT_DEVICES_PATH = '/agent/devices';
/** A device's token is `<device id>.<secret>`. */
export const AGENT_DEVICE_TOKEN_SEPARATOR = '.';

/** Key prefix of the server start time a browser last saw, by the status URL of its agent. */
export const AGENT_STARTUP_STORAGE_KEY_PREFIX = 'agent-startup:';

export const AGENT_REQUEST_TIMEOUT_MS = 10000;

/** What a server sends on the socket before it closes it, when its agent cannot start. */
export const AGENT_ERROR_METHOD = 'agent.error';

/** Runs a read-only tool of the server outside a session, e.g. to browse its folders. */
export const TOOLS_CALL_METHOD = 'tools.call';

export const ENVIRONMENT_SWITCH_NOTICE_DELAY_MS = 3000;

/** Connection status above the chat form. */
export const AGENT_STATUS_TEXT = {
	CONNECTING: 'Connecting to agent...',
	UNAVAILABLE: (reason: string) => `The agent cannot start: ${reason}`
} as const;

/** A session names its own server's models plainly, and other servers' models with this prefix: the tab sends their requests. */
export const SESSION_RELAY_MODEL_PREFIX = 'relay::';

export const SESSION_RELAY_TEXT = {
	NO_ANSWER: "The model's server sent no answer.",
	NOT_SESSION_MODEL: 'A session asked for a model other than its own.',
	UNKNOWN_SERVER:
		'A session waits for a model of a server this browser does not have. Add the server to continue it.'
} as const;

/** Where an added server says what it offers. */
export const AGENT_SERVER_PROPS_PATH = '/props';

/** Parts a model of an added server from that server's id: `<server id>::<model>`. */
export const MODEL_SERVER_SEPARATOR = '::';

export const MODEL_SERVER_TEXT = {
	UNKNOWN_SERVER: "The model's server is not added in this browser. Add it again to use the model."
} as const;

/** How often, and how many times, an added server is asked whether a model has loaded or unloaded. */
export const ADDED_MODEL_STATUS_POLL_MS = 1000;
export const ADDED_MODEL_STATUS_POLLS = 600;

/** What the app's own llama-server is called among the added ones. */
export const LOCAL_SERVER_LABEL = 'Local';

/** What an environment added by pairing link is, beside its name. */
export const REMOTE_ENVIRONMENT_LABEL = 'External';

export const AGENT_SERVER_TEXT = {
	ADD: 'Add environment...',
	ADD_DESCRIPTION: 'Run this command on the other computer and copy a link from Other devices.',
	ADD_SUBMIT: 'Connect',
	ADD_TITLE: 'Add environment',
	BACK_TO_LOCAL: 'Back to Local',
	CANCEL: 'Cancel',
	INVALID_CODE: 'Invalid or expired pairing code. Get a new link and try again.',
	LINK_LABEL: 'Pairing link or address',
	LINK_PLACEHOLDER: 'Paste a pairing link or server address',
	NO_TOKEN: 'This llama-server is too old to be used as an environment from another app.',
	NOT_A_LINK: 'Paste the whole pairing link, with the server address and the code.',
	NOT_AN_ADDRESS: 'Enter the address of a llama-server, e.g. http://192.168.1.20:8080.',
	REFUSED: 'The server refused the connection.',
	REMOVE: 'Remove environment',
	REMOVE_CONFIRM: 'Remove',
	REMOVE_DESCRIPTION: (name: string) =>
		`Remove ${name}? Its sessions stay on that computer, and it needs a new pairing link to be added again.`,
	SWITCH: 'Switch environment',
	THIS_SERVER: 'That is the Local environment.',
	UNAVAILABLE: (host: string) => `Cannot reach the environment ${host}. Switched back.`,
	UNREACHABLE:
		'Cannot reach the server. Check the address, and that it is not http from an https page.'
} as const;

/** Says where a session on another computer runs, on its sidebar row. */
export const AGENT_SESSION_ROW_LABEL = (environment: string): string => `Runs on ${environment}`;
/** The same, for a session whose environment does not answer. */
export const AGENT_SESSION_UNREACHABLE_LABEL = (environment: string): string =>
	`${environment} does not answer`;
