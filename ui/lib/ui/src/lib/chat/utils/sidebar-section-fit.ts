import {
	SIDEBAR_LIST_SCROLLER_ATTRIBUTE,
	SIDEBAR_ROW_MIN_SHARE,
	SIDEBAR_SECTION_CUT_MARGIN_PX,
	SIDEBAR_SECTION_ROWS_ATTRIBUTE,
	SIDEBAR_SHOW_MORE_ATTRIBUTE
} from '#lib/chat/constants/index.ts';

export interface SidebarSectionFit {
	/** Rows that fit whole before the section's "Show more" row. */
	count: number;
	/** Height its rows have left, down to a "Show more" row a margin short of the sidebar's end; 0 when all fit. */
	height: number;
}

/**
 * How many of a sidebar section's rows fit above what follows them, down to the bottom of the
 * list: all of them where they fit, otherwise as many as leave room for the "Show more" row and
 * a margin under it.
 * Nothing when the section cannot be measured (folded, or without a row yet).
 * @param slot - The section's slot in the list
 * @param total - Rows the section has
 * @param cutMargin - Room left under the "Show more" row of a section cut short
 */
export function fitSidebarSection(
	slot: HTMLElement,
	total: number,
	cutMargin = SIDEBAR_SECTION_CUT_MARGIN_PX
): SidebarSectionFit | null {
	const scroller = slot.closest<HTMLElement>(`[${SIDEBAR_LIST_SCROLLER_ATTRIBUTE}]`);
	const rows = slot.querySelector<HTMLElement>(`[${SIDEBAR_SECTION_ROWS_ATTRIBUTE}]`);
	const list = rows?.firstElementChild;
	const last = slot.parentElement?.lastElementChild;

	if (!scroller || !rows || !list || !last) return null;

	const heights = Array.from(list.children, (row) => row.clientHeight);
	// a row that slides in or out is shorter than it will be: the tallest one is a whole row
	const rowHeight = Math.max(0, ...heights);

	if (rowHeight === 0) return null;

	// rows with a summary line are taller: the cut is filled with the shortest whole row, so the
	// rows reach "Show more" whatever their mix; a sliding row is less than half a row
	const shortestRow = Math.min(
		...heights.filter((height) => height >= rowHeight * SIDEBAR_ROW_MIN_SHARE)
	);
	const rowGap = parseFloat(getComputedStyle(list).rowGap) || 0;
	const showMore = slot.querySelector<HTMLElement>(`[${SIDEBAR_SHOW_MORE_ATTRIBUTE}]`);
	const showMoreStyle = showMore && getComputedStyle(showMore);
	const rowsBox = rows.getBoundingClientRect();
	const scrollerBox = scroller.getBoundingClientRect();
	// the list's own layout, wherever it is scrolled to
	const top = rowsBox.top - scrollerBox.top + scroller.scrollTop;
	// what comes after the rows: the "Show more" row, and the sections under this one
	const below = last.getBoundingClientRect().bottom - rowsBox.bottom;
	const room =
		scroller.clientHeight - parseFloat(getComputedStyle(scroller).paddingBottom) - top - below;
	// the "Show more" row is sized like a chat's; it is counted in `below` only while it shows
	const showMoreHeight =
		showMore && showMoreStyle
			? showMore.offsetHeight + parseFloat(showMoreStyle.marginTop)
			: rowHeight + rowGap;
	const roomWithout = showMore ? room + showMoreHeight : room;

	if (total * (rowHeight + rowGap) - rowGap <= roomWithout) return { count: total, height: 0 };

	// cut short of the sidebar's end, so "Show more" has room to open into
	const height = Math.max(0, roomWithout - showMoreHeight - cutMargin);

	return { count: Math.floor((height + rowGap) / (shortestRow + rowGap)), height };
}
