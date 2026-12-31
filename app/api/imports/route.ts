import { listImports } from "@/app/lib/imports";
import { readSession } from "@/app/lib/session";

export async function GET() {
  const session = await readSession();

  if (!session) {
    return new Response(null, { status: 401 });
  }

  return Response.json(await listImports(session.id));
}
