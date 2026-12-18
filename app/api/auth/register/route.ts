import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword } from "@/lib/auth/password";
import { createSession } from "@/lib/auth/session";
import { registerSchema } from "@/lib/auth/validation";
import {
  successResponse,
  errorResponse,
  handleApiError,
} from "@/lib/api/response";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, password } = registerSchema.parse(body);

    // Check if user exists
    const existing = await prisma.user.findUnique({
      where: { email },
    });

    if (existing) {
      return errorResponse(
        "EMAIL_EXISTS",
        "An account with this email already exists",
        409
      );
    }

    // Persist the account once; a later session failure does not undo creation.
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(password),
      },
    });

    let authenticated = true;
    try {
      await createSession({ id: user.id, email: user.email, role: user.role });
    } catch {
      authenticated = false;
      console.error("Account created, but automatic sign-in could not establish a session.");
    }

    return successResponse(
      {
        authenticated,
        ...(authenticated ? {} : { message: "Your account was created. Please sign in to continue." }),
        user: {
          id: user.id,
          email: user.email,
          role: user.role,
        },
      },
      201
    );
  } catch (error) {
    // A competing request may claim the same email after our initial lookup.
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      return errorResponse("EMAIL_EXISTS", "An account with this email already exists. Please sign in.", 409);
    }
    return handleApiError(error);
  }
}
