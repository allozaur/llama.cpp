import { getContext, hasContext, setContext } from "svelte";

const DRAWER_PARENT_KEY = Symbol("drawer-parent");

/** Marks what a drawer holds as inside it, so a drawer opened from there can stack over it. */
export function setDrawerParent(): void {
  setContext(DRAWER_PARENT_KEY, true);
}

/** Whether the component sits inside a drawer, where a NestedRoot has a drawer to stack over. */
export function isInsideDrawer(): boolean {
  return (
    hasContext(DRAWER_PARENT_KEY) && getContext<boolean>(DRAWER_PARENT_KEY)
  );
}
