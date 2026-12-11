import { connection, NextResponse } from "next/server";

export async function GET() {
  await connection();
  return new NextResponse("OK", { status: 200 });
}
