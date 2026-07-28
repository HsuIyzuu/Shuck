import { env } from "cloudflare:workers";
import { handleShuckApi } from "@/lib/shuck-api";

const handle = (request: Request) => handleShuckApi(request, env);

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const DELETE = handle;
