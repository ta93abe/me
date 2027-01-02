import { describe, expect, it } from "vitest";

import { buildOgCardElement, wrapOgTitle } from "@/utils/og/card";

describe("wrapOgTitle", () => {
	it("returns an empty line for blank titles", () => {
		expect(wrapOgTitle("   ")).toEqual([""]);
	});

	it("collapses whitespace before wrapping", () => {
		expect(wrapOgTitle("Hello    World")).toEqual(["Hello World"]);
	});
});

describe("buildOgCardElement", () => {
	it("places the outlined wordmark on the card", () => {
		const node = buildOgCardElement({ title: "About" });
		expect(JSON.stringify(node)).toContain("data:image/svg+xml");
	});
});
