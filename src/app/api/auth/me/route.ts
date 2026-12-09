import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/session";

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  if (!session) {
    return NextResponse.json(
      { authenticated: false },
      { status: 401 }
    );
  }

  const settings = await prisma.appSettings.findUnique({
    where: { id: "singleton" },
    select: { companyName: true },
  });

  return NextResponse.json(
    {
      authenticated: true,
      role: session.role,
      companyName: settings?.companyName ?? "My-LOGIST",
    },
    { status: 200 }
  );
}
