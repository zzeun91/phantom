import { handleApiRequest } from "./api";

interface Env {
  DB: D1Database;
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return handleApiRequest(request, env.DB);
    }
    return Promise.resolve(
      new Response("Not Found", {
        status: 404,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      }),
    );
  },
} satisfies ExportedHandler<Env>;
