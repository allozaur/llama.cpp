/** Who can open this computer's server from another device, as the Agent app sets it. */
export enum RemoteReach {
	LOCAL = 'local',
	NETWORK = 'network',
	TAILSCALE = 'tailscale'
}
