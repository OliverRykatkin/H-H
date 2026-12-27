/** Lokal HTTP-server på /mcp, samma protokoll som den publika servern ska ha. Lyssnar bara på den egna datorn. */
import { createServer as createHttpServer } from "node:http";
import { localhostHostValidation, localhostOriginValidation, toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { eu, riksdag } from "./config";
import { createServer } from "./tools";

const port = Number(process.env.PORT || 8787);
const handle = toNodeHandler(createMcpHandler(() => createServer(riksdag, eu)));
const hostOk = localhostHostValidation();
const originOk = localhostOriginValidation();

createHttpServer((req, res) => {
  if (!hostOk(req, res) || !originOk(req, res)) return;
  if (new URL(req.url ?? "/", "http://localhost").pathname !== "/mcp") {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("MCP-servern finns på /mcp\n");
    return;
  }
  void handle(req, res);
}).listen(port, "127.0.0.1", () => console.error(`Mandatorns MCP-server: http://localhost:${port}/mcp`));
