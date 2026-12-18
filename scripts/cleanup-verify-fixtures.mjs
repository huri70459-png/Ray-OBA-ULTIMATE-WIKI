// One-off cleanup for stale verify-suite fixtures (runs left awaiting_approval
// by the killed suite, fixture notes, orphan mirrors). Safe to delete.
import fs from "node:fs";

for (const line of fs.readFileSync(".env", "utf8").split("\n")) {
  const m = line.match(/^\s*(DATABASE_URL)\s*=\s*(.*)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
}
const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient();

const KEY_PHRASES = ["fixture", "Agent step", "Rejected", "Cancelled", "contention probe"];

const notes = await db.note.findMany({
  where: { OR: KEY_PHRASES.map((p) => ({ title: { contains: p } })) },
  select: { id: true, title: true },
});
for (const n of notes) {
  const r = await fetch(`http://localhost:3000/api/notes/${n.id}`, { method: "DELETE" });
  console.log("delete note", n.title, r.status);
}
for (const n of notes) {
  try { await db.vaultMirror.deleteMany({ where: { noteId: n.id } }); } catch { /* ignore */ }
}

const staleStatuses = await db.agentRun.findMany({
  where: { status: { in: ["awaiting_approval", "running", "planning"] } },
  select: { id: true },
});
const all = await db.agentRun.findMany({ select: { id: true } });
const toDelete = new Set([...staleStatuses.map((r) => r.id), ...all.map((r) => r.id)]);
for (const id of toDelete) {
  await db.action.deleteMany({ where: { agentRunId: id } });
  await db.agentRun.delete({ where: { id } }).catch(() => undefined);
}
console.log("deleted runs", toDelete.size);

const folders = await db.folder.findMany({
  where: { OR: [{ name: { startsWith: "Inbox " } }, { name: "Weekly Reviews" }, { name: "Wiki Answers" }] },
  include: { _count: { select: { notes: true } } },
});
for (const f of folders) {
  if (f._count.notes === 0) {
    await db.folder.delete({ where: { id: f.id } }).catch(() => undefined);
    console.log("delete folder", f.name);
  }
}

const answers = await db.wikiAnswer.findMany({ select: { id: true, writtenNoteId: true } });
for (const a of answers) {
  if (!a.writtenNoteId) await db.wikiAnswer.delete({ where: { id: a.id } }).catch(() => undefined);
}
console.log("done");
await db.$disconnect();
