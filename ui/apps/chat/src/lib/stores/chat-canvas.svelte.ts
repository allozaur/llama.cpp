import type { BackgroundTask } from '#lib/types/index.ts';

type CanvasTab = { id: string; title: string } & ({ html: string } | { task: BackgroundTask });

class ChatCanvasStore {
	activeId = $state('');
	open = $state(false);
	tabs = $state.raw<CanvasTab[]>([]);
	width = $state(0);

	close(id: string) {
		const index = this.tabs.findIndex((tab) => tab.id === id);

		if (index < 0) return;

		this.tabs = this.tabs.filter((tab) => tab.id !== id);

		if (id !== this.activeId) return;

		this.activeId = (this.tabs[index] ?? this.tabs.at(-1))?.id ?? '';

		if (!this.tabs.length) this.open = false;
	}

	hasTask(id: number) {
		return this.tabs.some((tab) => 'task' in tab && tab.task.id === id);
	}

	openTask(task: BackgroundTask) {
		this.show({ id: 'task-' + task.id, task, title: task.description || task.command });
	}

	openTasks(tasks: BackgroundTask[]) {
		for (const task of tasks.toReversed()) this.openTask(task);
	}

	openVisual({ html, id, title }: { html: string; id: string; title: string }) {
		this.show({ html, id: 'visual-' + id, title });
	}

	reset() {
		this.open = false;
		this.tabs = [];
		this.width = 0;
		this.activeId = '';
	}

	private show(tab: CanvasTab) {
		const index = this.tabs.findIndex((item) => item.id === tab.id);

		this.tabs =
			index < 0 ? [...this.tabs, tab] : this.tabs.map((item) => (item.id === tab.id ? tab : item));
		this.activeId = tab.id;
		this.open = true;
	}
}

export const chatCanvasStore = new ChatCanvasStore();
