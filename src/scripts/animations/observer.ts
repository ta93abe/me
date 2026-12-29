const animatedElements = document.querySelectorAll("[data-animate]");

if (animatedElements.length > 0) {
	const observer = new IntersectionObserver(
		(entries) => {
			for (const entry of entries) {
				if (entry.isIntersecting) {
					entry.target.classList.add("is-visible");
					observer.unobserve(entry.target);
				}
			}
		},
		{ threshold: 0.1 },
	);

	for (const el of animatedElements) {
		observer.observe(el);
	}
}
