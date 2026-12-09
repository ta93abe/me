const enhanced = new WeakSet<HTMLElement>();

function enhanceFilterComponent(filterComponent: HTMLElement): void {
	if (enhanced.has(filterComponent)) {
		return;
	}

	const containerId = filterComponent.dataset.container;
	if (!containerId) return;

	const container = document.getElementById(containerId);
	if (!container) return;

	enhanced.add(filterComponent);

	const items = Array.from(
		container.querySelectorAll<HTMLElement>("[data-item]"),
	);
	const filterChips =
		filterComponent.querySelectorAll<HTMLButtonElement>(".filter-chip");
	const resultCount = filterComponent.querySelector(".result-count");
	const filterStatus = filterComponent.querySelector(".filter-status");
	const activeFilterArea = filterComponent.querySelector(".active-filter-area");
	const activeFilterTag = filterComponent.querySelector(".active-filter-tag");
	const resetFilterBtn = filterComponent.querySelector(".reset-filter-btn");
	const emptyState = filterComponent.querySelector(".empty-state");
	const resetAllBtn = filterComponent.querySelector(".reset-all-btn");

	let currentTag = "all";

	function syncChipStates() {
		filterChips.forEach((chip) => {
			const isActive = (chip.dataset.tag ?? "all") === currentTag;
			chip.classList.toggle("active", isActive);
			chip.setAttribute("aria-pressed", isActive ? "true" : "false");
		});
	}

	function updateActiveFilterArea() {
		if (!activeFilterArea || !activeFilterTag) return;

		if (currentTag === "all") {
			activeFilterArea.classList.add("hidden");
			activeFilterArea.classList.remove("flex");
		} else {
			activeFilterArea.classList.remove("hidden");
			activeFilterArea.classList.add("flex");
			activeFilterTag.textContent = currentTag;
		}
	}

	function updateResultCount(count: number, total: number) {
		if (!resultCount) return;
		if (currentTag === "all") {
			resultCount.textContent = `${total}件を表示中`;
		} else {
			resultCount.textContent = `${count} / ${total}件を表示中`;
		}
	}

	function updateStatus(count: number, total: number, announce: boolean) {
		if (!filterStatus || !announce) return;
		if (currentTag === "all") {
			filterStatus.textContent = `すべて（${total}件）を表示中`;
		} else {
			filterStatus.textContent = `タグ「${currentTag}」で${count}件を表示中`;
		}
	}

	function updateEmptyState(count: number) {
		if (!emptyState) return;

		if (count === 0) {
			emptyState.classList.remove("hidden");
			container?.classList.add("hidden");
		} else {
			emptyState.classList.add("hidden");
			container?.classList.remove("hidden");
		}
	}

	function applyFilter(announce = false) {
		let visibleCount = 0;

		items.forEach((item) => {
			const matches =
				currentTag === "all" ||
				(item.dataset.tags ? item.dataset.tags.split(",") : []).includes(
					currentTag,
				);
			item.hidden = !matches;
			item.classList.toggle("filter-hidden", !matches);
			if (matches) {
				visibleCount += 1;
			}
		});

		updateResultCount(visibleCount, items.length);
		updateStatus(visibleCount, items.length, announce);
		updateActiveFilterArea();
		updateEmptyState(visibleCount);
	}

	function resetToAll() {
		currentTag = "all";
		syncChipStates();
		applyFilter(true);
	}

	filterChips.forEach((chip) => {
		chip.addEventListener("click", () => {
			currentTag = chip.dataset.tag ?? "all";
			syncChipStates();
			applyFilter(true);
		});
	});

	resetFilterBtn?.addEventListener("click", resetToAll);
	resetAllBtn?.addEventListener("click", resetToAll);

	syncChipStates();
	applyFilter(false);
}

export function enhanceFilterSort(root: ParentNode = document): void {
	if (root instanceof HTMLElement && root.matches("[data-filter-sort]")) {
		enhanceFilterComponent(root);
		return;
	}
	root
		.querySelectorAll<HTMLElement>("[data-filter-sort]")
		.forEach(enhanceFilterComponent);
}

enhanceFilterSort();
