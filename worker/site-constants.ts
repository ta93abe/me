import { SITE } from "../src/config/site.ts";

export const SITE_URL = SITE.url;
export const SITE_HOST = new URL(SITE.url).host;
export const SITE_TITLE = `${SITE.name} / ${SITE.handle}`;

export const CONTENT_SIGNAL = "ai-train=no, search=yes, ai-input=yes";
