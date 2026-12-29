import { expect, test } from "@playwright/test";

const MIN_HSTS_MAX_AGE = 15_552_000; // 180 days — Lighthouse has-hsts baseline

function parseMaxAge(hsts: string | undefined): number | null {
	if (!hsts) {
		return null;
	}
	const match = hsts.match(/max-age=(\d+)/i);
	return match ? Number(match[1]) : null;
}

test.describe("Security headers", { tag: "@smoke" }, () => {
	test("public HTML and discovery routes send baseline security headers", async ({
		request,
	}) => {
		const paths = ["/", "/blog/", "/llms.txt", "/.well-known/security.txt"];

		for (const path of paths) {
			const response = await request.fetch(path, { maxRedirects: 0 });
			expect(response.ok(), path).toBeTruthy();
			const headers = response.headers();
			const hsts = headers["strict-transport-security"];
			expect(hsts, `${path} missing Strict-Transport-Security`).toBeTruthy();
			const maxAge = parseMaxAge(hsts);
			expect(maxAge, `${path} max-age`).not.toBeNull();
			expect(maxAge!, `${path} max-age too short`).toBeGreaterThanOrEqual(
				MIN_HSTS_MAX_AGE,
			);
			expect(hsts!.toLowerCase(), `${path} preload`).not.toContain("preload");
			expect(headers["x-frame-options"], `${path} X-Frame-Options`).toBe(
				"DENY",
			);
			expect(
				headers["x-content-type-options"],
				`${path} X-Content-Type-Options`,
			).toBe("nosniff");
			expect(headers["referrer-policy"], `${path} Referrer-Policy`).toBe(
				"strict-origin-when-cross-origin",
			);
			expect(
				headers["permissions-policy"],
				`${path} Permissions-Policy`,
			).toBeTruthy();
		}
	});
});
