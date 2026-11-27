
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Database connection test
    if (url.pathname === "/api/health") {
      try {
        await env.DB
          .prepare("SELECT id FROM appointments LIMIT 1")
          .first();

        return Response.json({
          success: true,
          website: "Lumina Dental Studio",
          database: "Connected"
        }, {
          headers: { "Cache-Control": "no-store" }
        });

      } catch {
        return Response.json({
          success: false,
          database: "Connection failed"
        }, {
          status: 500
        });
      }
    }

    // Reject unknown API requests
    if (url.pathname.startsWith("/api/")) {
      return Response.json({
        error: "Endpoint not found"
      }, {
        status: 404
      });
    }

    // Serve the existing React website
    return env.ASSETS.fetch(request);
  }
};
