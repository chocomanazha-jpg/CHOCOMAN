import { createMock } from "./mock-supabase.mjs";
const m = createMock(process.argv[2]); const port = await m.listen(Number(process.argv[3]) || 8301); console.log("mock on", port);
