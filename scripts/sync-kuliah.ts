import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { syncEdlinkSnapshotToSupabase } from "../src/lib/kuliah-storage";
import type { EdlinkStatusSnapshot } from "../src/lib/kuliah-types";

dotenv.config({ path: path.join(process.cwd(), ".env") });
dotenv.config({ path: path.join(process.cwd(), ".env.local") });

const DEFAULT_EDLINK_PATH =
  process.env.KULIAH_STATUS_JSON_PATH ||
  "C:\\Users\\AkaruiShiro\\Documents\\workspace\\Kuliah\\scripts\\edlink_status.json";

function parseArgs(argv: string[]) {
  let filePath = DEFAULT_EDLINK_PATH;
  let userId = process.env.ALLOWED_EMAIL || "najwanoctavian@gmail.com";

  for (let i = 0; i < argv.length; i += 1) {
    if ((argv[i] === "--file" || argv[i] === "-f") && argv[i + 1]) {
      filePath = argv[i + 1];
      i += 1;
    } else if ((argv[i] === "--user" || argv[i] === "-u") && argv[i + 1]) {
      userId = argv[i + 1];
      i += 1;
    }
  }

  return { filePath, userId };
}

async function main() {
  const { filePath, userId } = parseArgs(process.argv.slice(2));
  const resolved = path.resolve(filePath);

  if (!fs.existsSync(resolved)) {
    console.error(`File edlink_status.json tidak ditemukan: ${resolved}`);
    process.exit(1);
  }

  const raw = fs.readFileSync(resolved, "utf8");
  const snapshot = JSON.parse(raw) as EdlinkStatusSnapshot;

  if (!Array.isArray(snapshot.courses)) {
    console.error("Format JSON tidak valid: properti 'courses' tidak ditemukan.");
    process.exit(1);
  }

  const result = await syncEdlinkSnapshotToSupabase(snapshot, userId);
  console.log("Sinkronisasi Kuliah -> Supabase berhasil:");
  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error("Sinkronisasi Kuliah gagal:", error);
  process.exit(1);
});
