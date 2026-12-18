// One-off recovery: restore the user's Verify Phase1 roundtrip 1797556476419
// note (deleted by mistake by cleanup-verify-fixtures) from its latest
// revision snapshot, re-creating the DB row and vault file.
import fs from "node:fs";
import path from "node:path";

for (const line of fs.readFileSync(".env", "utf8").split("\n")) {
  const m = line.match(/^\s*(DATABASE_URL)\s*=\s*(.*)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
}
const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient();

const TITLE = "Verify Phase1 roundtrip 1797556476419";
const rev = await db.noteRevision.findFirst({
  where: { title: { contains: "1797556476419" } },
  orderBy: { createdAt: "desc" },
});
if (!rev) {
  console.log("no revision snapshot found");
  process.exit(1);
}
const title = rev.title;
const content = rev.content;
console.log("found revision", rev.id, "title:", title, "content chars:", content.length);

const stamp = Date.now();
const note = await db.note.create({
  data: { title, content, type: "markdown", order: stamp },
});
const safeName = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const vaultPath = path.join("guides", `${safeName}-${String(stamp).slice(-6)}.md`);
await db.vaultMirror.create({
  data: { noteId: note.id, vaultPath, baseContent: content, baseHash: "" },
});
const abs = path.join("vault", vaultPath);
fs.mkdirSync(path.dirname(abs), { recursive: true });
fs.writeFileSync(abs, content);
console.log("restored note", note.id, "->", abs);
await db.$disconnect();
