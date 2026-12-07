import { defineMiddleware } from "astro:middleware";

import { handleMiddlewareRequest } from "@/lib/middleware-handler";

export const onRequest = defineMiddleware((context, next) =>
	handleMiddlewareRequest(context, next),
);
