import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const ALLOWED_PREFIXES = ["rest/v1/", "auth/v1/", "storage/v1/"];

const FORWARD_REQUEST_HEADERS = [
  "apikey",
  "authorization",
  "content-type",
  "accept",
  "accept-profile",
  "content-profile",
  "prefer",
  "range",
  "range-unit",
  "x-client-info",
  "x-supabase-api-version",
  "if-match",
  "if-none-match",
];

const FORWARD_RESPONSE_HEADERS = [
  "content-type",
  "content-range",
  "preference-applied",
  "x-sb-request-id",
];

async function proxyToSupabase(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl || supabaseUrl.includes("placeholder.supabase.co")) {
    return NextResponse.json(
      { message: "Supabase URL is not configured on server" },
      { status: 500 }
    );
  }

  const { path } = await context.params;
  const subpath = (path || []).join("/");

  if (!ALLOWED_PREFIXES.some((prefix) => subpath.startsWith(prefix))) {
    return NextResponse.json({ message: "Forbidden proxy path" }, { status: 403 });
  }

  const targetUrl = new URL(`${subpath}${req.nextUrl.search}`, `${supabaseUrl.replace(/\/+$/, "")}/`);

  const forwardHeaders = new Headers();
  for (const name of FORWARD_REQUEST_HEADERS) {
    const val = req.headers.get(name);
    if (val) forwardHeaders.set(name, val);
  }

  const hasBody = !["GET", "HEAD"].includes(req.method.toUpperCase());
  const body = hasBody ? await req.arrayBuffer() : undefined;

  try {
    const upstream = await fetch(targetUrl.toString(), {
      method: req.method,
      headers: forwardHeaders,
      body: hasBody && body && body.byteLength > 0 ? body : undefined,
      cache: "no-store",
    });

    const responseHeaders = new Headers();
    for (const name of FORWARD_RESPONSE_HEADERS) {
      const val = upstream.headers.get(name);
      if (val) responseHeaders.set(name, val);
    }

    const upstreamBody = await upstream.arrayBuffer();
    return new NextResponse(upstreamBody, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (err) {
    return NextResponse.json(
      {
        message:
          err instanceof Error
            ? `Unable to reach database server: ${err.message}`
            : "Unable to reach database server",
      },
      { status: 502 }
    );
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyToSupabase(req, context);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyToSupabase(req, context);
}

export async function PUT(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyToSupabase(req, context);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyToSupabase(req, context);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  return proxyToSupabase(req, context);
}
