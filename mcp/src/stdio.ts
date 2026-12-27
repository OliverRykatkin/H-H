/** Startas av klienten själv (Claude Code, Claude Desktop). Inget annat än MCP får skrivas till stdout. */
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { eu, riksdag } from "./config";
import { createServer } from "./tools";

serveStdio(() => createServer(riksdag, eu));
