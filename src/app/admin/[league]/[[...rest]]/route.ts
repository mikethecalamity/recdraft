import { NextResponse } from "next/server";

/** Old league admin addresses (/admin/bvla/...) moved to /bvla/admin/...; forward them. */
export async function GET(request: Request, { params }: RouteContext<"/admin/[league]/[[...rest]]">) {
  const { league, rest } = await params;
  const url = new URL(request.url);
  const path = [league, "admin", ...(rest ?? [])].map(encodeURIComponent).join("/");
  return NextResponse.redirect(new URL(`/${path}${url.search}`, url.origin), 308);
}
