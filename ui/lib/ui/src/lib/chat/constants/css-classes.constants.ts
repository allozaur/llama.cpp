export {
	BOX_BORDER,
	FILTER_TOGGLE_ITEM_CLASS,
	FILTER_TRIGGER_CLASS,
	ICON_CLASS_DEFAULT,
	INPUT_CLASSES,
	PANEL_CLOSE_MOBILE_CLASS
} from '@ggml-org/llama-ui/constants';
export {
	MODEL_BADGE_CLASS,
	MODEL_QUANT_BADGE_CLASS,
	MODEL_VARIANT_BADGE_CLASS
} from '@ggml-org/llama-ui/models';

export const CHAT_FORM_POPOVER_MAX_HEIGHT = 'max-h-80';

/** Shape of a chat tab, shared with the breadcrumb items next to the project tabs. */
export const TAB_SURFACE_CLASS =
	'flex h-8 items-center rounded-lg border text-body-sm whitespace-nowrap backdrop-blur-xl';

/** Tab surface at rest: invisible until hovered. */
export const TAB_SURFACE_IDLE_CLASS =
	'border-transparent hover:bg-primary/10 hover:border-border/10 hover:shadow-(--elevation-control)';

/** A round matte glass key (see GlassKey): white glass over the page, a faint hairline, and
 *  matte-key's blur and saturation with its small shadow, so what scrolls under it softens. */
export const GLASS_KEY_CLASS =
	'matte-key flex shrink-0 cursor-pointer items-center justify-center rounded-full border border-border/20 bg-(--surface-glass) text-accent-foreground outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50';

/** Tab surface of the open tab: the sidebar's own ground, as the side panel's cards have. */
export const TAB_SURFACE_ACTIVE_CLASS =
	'matte-key bg-(--sidebar-background) border-border/10 text-accent-foreground hover:bg-primary/15';

/** The chat form's card: the input and its keys, without the row of controls under it. */
export const CHAT_FORM_INPUT_AREA_SELECTOR = '[data-slot="input-area"]';

/** Selects the focused chat-form input (either renderer) to restore focus after model actions. */
export const CHAT_INPUT_FOCUS_SELECTOR =
	'[data-slot="input-area"] textarea, [data-slot="input-area"] [contenteditable="true"]';

/** Search input of an open dropdown-menu, focused after the menu mounts. */
export const DROPDOWN_MENU_CONTENT_SEARCH_SELECTOR = '[data-slot="dropdown-menu-content"] input';

/**
 * Sticky offset of a model-list group heading under the dropdown's search block:
 * the search header exposes its height as `--dropdown-sticky-height`, and the
 * heading overlaps the header's bottom border, so the two stack without a gap.
 */
export const SELECTOR_GROUP_STICKY_OFFSET = 'top: calc(var(--dropdown-sticky-height, 0px) - 1px)';

/** A model's name in the selector's list, lighter than the section headings above it. */
export const MODELS_SELECTOR_NAME_CLASS = 'font-normal';

/** A family heading in the selector's list; on desktop it stands apart from the family above it. */
export const MODELS_SELECTOR_FAMILY_HEADING_CLASS =
	'flex items-center gap-2 px-2 py-1.5 select-none max-md:py-2.5 md:mt-1';

/** Column grid shared by every row of the models list: the model, its status, its actions.
 *  Below md the status column is dropped, so a phone gives the whole width to the model id
 *  and floats the row's last cell at the row's end. */
export const MODEL_ROW_GRID_CLASS =
	'grid grid-cols-[minmax(0,1fr)] items-center gap-3 md:grid-cols-[minmax(0,1fr)_3rem_3rem] md:gap-4';

/** The line of facts under a model's name in the models list, in line with the name. */
export const MODEL_ROW_META_CLASS =
	'flex min-w-0 items-center gap-1.5 text-caption text-muted-foreground';

/** Last cell of a row: its actions menu, or its fold control. A phone floats it at the
 *  row's end, inside the clearance the first cell leaves in front of it. */
export const MODEL_ROW_TRAILING_CELL_CLASS =
	'max-md:absolute max-md:top-1/2 max-md:right-3 max-md:-translate-y-1/2';

/** Small Tailwind size class for inline icons. */
export const ICON_CLASS_SM = 'size-icon-sm';

/** Extra-small Tailwind size class for inline icons. */
export const ICON_CLASS_XS = 'size-icon-xs';

/**
 * The model selector's trigger, a ghost button under the chat form: no fill and no blur at rest,
 * so it shows exactly the colour behind it.
 */
/** The small controls around the chat form (the model, folder, system message and permission
 *  chips) on top of the `xs` button: one row's height, and text as large as the form's own. */
export const CHAT_FORM_CONTROL_TEXT_CLASS = 'h-6 py-0 text-body-sm font-normal';

export const MODEL_TRIGGER_CLEAR_CLASS = 'bg-transparent backdrop-blur-none';

/** The icon of the form's add and send keys: 2px larger on a phone, where the keys are larger too. */
/** A row of a card in the chat screen's side panel: an icon, then what it says. */
/** A message in the chat's column, set apart from the one above it. */
export const CHAT_MESSAGE_ROW_CLASS = 'mx-auto mt-8 w-full max-w-(--chat-column-width)';

/**
 * The rows of such a card: they reach out into its padding, so their icons stand under its title.
 */
export const CHAT_SIDE_PANEL_ROWS_CLASS = '-mx-2 flex flex-col';

/**
 * Takes back as much of a card's padding under rows that end it, so the last row's surface is as
 * far from the card's end as from its sides.
 */
export const CHAT_SIDE_PANEL_ROWS_END_CLASS = '-mb-2';

/** A side panel card's row; taller on a phone, where the session drawer shows it, for a finger. */
export const CHAT_SIDE_PANEL_ROW_CLASS =
	'flex h-8 w-full min-w-0 items-center gap-2.5 rounded-md px-2 text-left max-md:h-10';

export const CHAT_FORM_KEY_ICON_CLASS = 'size-icon-md max-md:size-4.5';

/**
 * The surface of a key in the chat form, as the + button wears it: the page's own fill, lifted by
 * the key's edge and shadow. A phone's model selector takes it too, so the form's controls read as
 * one row of keys.
 */
export const CHAT_FORM_KEY_SURFACE_CLASS =
	'bg-background shadow-(--elevation-key) dark:bg-muted-foreground/15';

/**
 * The content of any model selector's trigger button, pulled in by 4px where a model id ends with
 * its chips (params, quantization, a draft): those are 16px tall in a 24px button, which already
 * leaves them 4px above and below, and the button's own 8px of padding makes that edge look wrong.
 * Where the id is a name alone nothing sticks out at the edge, so nothing is pulled in — the pull
 * follows the badges the id actually renders, on the badge group's own slot. Every trigger takes
 * it — the desktop dropdown under the chat form and beside an assistant message, the phone's
 * button, and the lone model's own button — so the rule holds wherever a model is named.
 */
export const MODEL_TRIGGER_CONTENT_CLASS = 'has-[[data-slot=model-id-badges]]:-mr-1';

/**
 * A phone's form while its text has the focus, so the keyboard is up: what is under it then is
 * the keyboard's bar, not the screen's edge or the home indicator, and the form keeps only a small
 * gap from it. The installed app's value makes up for how much lower its card rests (see
 * CHAT_FORM_INSTALLED_APP_PLAIN_DROP_PX).
 */
export const CHAT_FORM_TYPING_BOTTOM_CLASS = {
	browser: 'max-md:has-[[contenteditable]:focus]:-bottom-2',
	installedApp: 'max-md:has-[[contenteditable]:focus]:bottom-1'
} as const;

/** A Hugging Face model's details drawer: room for the model card's README. */
export const HUB_MODEL_DRAWER_CLASS =
	'data-[vaul-drawer-direction=bottom]:h-[85dvh] data-[vaul-drawer-direction=bottom]:max-h-[85dvh] data-[vaul-drawer-direction=right]:w-[48rem] data-[vaul-drawer-direction=right]:max-w-[calc(100vw-2rem)] data-[vaul-drawer-direction=right]:sm:max-w-[48rem]';

/** An installed model's details drawer: its configuration fields, two thirds of the Hub drawer. */
export const MODEL_DETAILS_DRAWER_CLASS =
	'data-[vaul-drawer-direction=bottom]:h-[85dvh] data-[vaul-drawer-direction=bottom]:max-h-[85dvh] data-[vaul-drawer-direction=right]:w-[32rem] data-[vaul-drawer-direction=right]:max-w-[calc(100vw-2rem)] data-[vaul-drawer-direction=right]:sm:max-w-[32rem]';
