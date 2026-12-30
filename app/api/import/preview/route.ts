import { NextRequest } from "next/server";
import { withAuth } from "@/lib/api/withAuth";
import { createPreview, createPreviewFromText } from "@/lib/import/parser";
import { successResponse, errorResponse, handleApiError } from "@/lib/api/response";

export const POST = withAuth(async (request: NextRequest) => {
  try {
    const contentType = request.headers.get("content-type") || "";
    let preview;

    if (contentType.includes("application/json")) {
      const body = await request.json();
      if (!body?.csv) {
        return errorResponse("NO_FILE", "No file provided", 400);
      }
      preview = await createPreviewFromText(body.csv as string);
    } else {
      const formData = await request.formData();
      const file = formData.get("file") as File | null;

      if (!file) {
        return errorResponse("NO_FILE", "No file provided", 400);
      }

      if (!file.name.endsWith(".csv")) {
        return errorResponse("INVALID_FORMAT", "Only CSV files are supported", 400);
      }

      preview = await createPreview(file);
    }

    if (preview.format === 'audible') return errorResponse('AUDIBLE_IMPORT', 'Choose the Audible tab to import audiobooks into Other reading without adding owned physical books.', 400);
    if (preview.format === "goodreads") {
      return errorResponse('GOODREADS_IMPORT', 'Choose the Goodreads tab to import this file with reading statuses, wishlist choices and an ownership preview.', 400);
    }

    return successResponse({ preview });
  } catch (error) {
    return handleApiError(error);
  }
});
