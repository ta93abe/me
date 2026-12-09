import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

describe("/rss.xml", () => {
	it("keeps the Astro Worker build enabled with an on-demand route", () => {
		const route = readFileSync(
			join(process.cwd(), "src/pages/rss.xml.ts"),
			"utf8",
		);
		expect(route).toContain("export const prerender = false;");
	});
});
