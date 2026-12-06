import sharp from "sharp";

import { gadgetImageBytes } from "./images-binary.ts";
import { GADGET_SOURCE_WIDTH } from "./images.ts";

export async function resizeGadgetThumb(
	slug: string,
	width: number,
): Promise<Uint8Array<ArrayBuffer>> {
	const original = gadgetImageBytes(slug);
	if (!Number.isInteger(width) || width <= 0 || width >= GADGET_SOURCE_WIDTH) {
		return original;
	}

	const out = await sharp(original)
		.resize(width, width, { fit: "inside" })
		.webp({ quality: 80 })
		.toBuffer();
	return new Uint8Array(out);
}
