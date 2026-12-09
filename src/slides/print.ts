function addClassToken(
	tag: string,
	requiredToken: string,
	addedToken: string,
): string {
	return tag.replace(/\bclass="([^"]*)"/, (full, classValue: string) => {
		const tokens = classValue.split(/\s+/).filter(Boolean);
		if (!tokens.includes(requiredToken) || tokens.includes(addedToken)) {
			return full;
		}
		return `class="${[...tokens, addedToken].join(" ")}"`;
	});
}

/**
 * print / PDF 用に、プレイヤー向けに出したスライドをすべて開く。
 * - 全スライドを is-active にし、hidden / inert を外す
 * - クリックで出す fragment とコードの段階ハイライトを最初から見せる（プレイヤーの一覧と同じ）
 * - 画像の遅延読み込みを外す（PDF の撮影時に読み込まれていないことがある。<Tweet /> のアバターなど）
 */
export function revealPrintSlidesHtml(html: string): string {
	return html
		.replace(/<section\b[^>]*>/g, (tag) => {
			if (!/\bclass="[^"]*\bslide\b[^"]*"/.test(tag)) {
				return tag;
			}
			const activated = addClassToken(tag, "slide", "is-active");
			return activated
				.replace(/\s+hidden(?:=(?:"[^"]*"|'[^']*'|[^\s>]*))?(?=[\s>])/g, "")
				.replace(/\s+inert(?:=(?:"[^"]*"|'[^']*'|[^\s>]*))?(?=[\s>])/g, "");
		})
		.replace(
			/<[a-z][a-z0-9-]*\b[^>]*\bclass="[^"]*\bfragment\b[^"]*"[^>]*>/gi,
			(tag) => addClassToken(tag, "fragment", "is-visible"),
		)
		.replace(
			/<[a-z][a-z0-9-]*\b(?=[^>]*\bdata-click-highlight=)[^>]*\bclass="[^"]*\bline\b[^"]*"[^>]*>/gi,
			(tag) => addClassToken(tag, "line", "is-highlighted"),
		)
		.replace(/\s+loading="lazy"/g, "");
}
