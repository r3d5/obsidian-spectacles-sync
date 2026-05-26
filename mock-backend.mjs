// Local mock backend for testing the plugin's sync flow.
// Run: node mock-backend.mjs   (listens on http://localhost:3939)
import http from "http";

const PORT = Number(process.env.PORT) || 3939;

http
  .createServer((req, res) => {
    if (req.method === "POST" && req.url === "/sync") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        try {
          const p = JSON.parse(body);
          console.log(
            `[sync] pin=${p.pin} vault="${p.vaultName}" notes=${p.stats?.noteCount} links=${p.stats?.linkCount} tags=${p.stats?.tagCount} bytes=${body.length}`
          );
        } catch {
          console.log(`[sync] non-JSON body (${body.length} bytes)`);
        }
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }
    res.writeHead(404);
    res.end();
  })
  .listen(PORT, () => console.log(`mock backend listening on http://localhost:${PORT}  (POST /sync)`));
