import { connection, NextResponse } from "next/server";

export async function GET() {
  let a = 1
  await connection();
  return new NextResponse("OK", { status: 200 });
}
