const HEAD_SCAN_LIMIT = 100_000;
const HEAD_END_PATTERN = /<\/head>/i;
const HTML_COMMENT_PATTERN = /<!--[\s\S]*?-->/g;

function headPrefix(html: string): string {
	const end = html.search(HEAD_END_PATTERN);
	const slice =
		end === -1
			? html.slice(0, HEAD_SCAN_LIMIT)
			: html.slice(0, Math.min(end + "</head>".length, HEAD_SCAN_LIMIT));
	return slice.replace(HTML_COMMENT_PATTERN, "");
}

/** HTML の `<head>` 内の robots メタに noindex があるか。属性順の両方を見る。 */
export function htmlHasNoindex(html: string): boolean {
	const head = headPrefix(html);
	return (
		/<meta\b[^>]*\bname=["']robots["'][^>]*\bcontent=["'][^"']*\bnoindex\b/i.test(
			head,
		) ||
		/<meta\b[^>]*\bcontent=["'][^"']*\bnoindex\b[^"']*["'][^>]*\bname=["']robots["']/i.test(
			head,
		)
	);
}
