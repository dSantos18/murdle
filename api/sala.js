import { criarHandlers } from "../server/http.js";
import { criarRepositorioNeon } from "../server/neon-room-store.js";

const handlers = criarHandlers(criarRepositorioNeon);

export function GET(request) {
  return handlers.GET(request);
}

export function POST(request) {
  return handlers.POST(request);
}
