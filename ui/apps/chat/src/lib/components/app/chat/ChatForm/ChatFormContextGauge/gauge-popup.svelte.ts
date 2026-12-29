// Open state of the gauge's popover, which the panel inside it closes
export const gaugePopup = $state({ open: false });

export function gaugePopupClose(): void {
	gaugePopup.open = false;
}
