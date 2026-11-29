import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { isDeployed } from "./env.js";

/** `also`: other boxes the name spans when it sits across a box line. */
export type StoredPlacement = { reviewer: string; employee: string; box: string; x: number; y: number; also?: string[]; updatedAt: string };
export type StoredCalibration = { id: string; updatedAt: string; placements: number };
export type PlaceInput = Omit<StoredPlacement, "updatedAt">;
export type StoredNote = { employee: string; text: string; updatedAt: string };

/** Everything the API reads or writes. Firestore in production; in memory for tests and local dev. */
export interface Store {
  managerOverrides(): Promise<{ employee: string; manager: string }[]>;
  setManager(employee: string, manager: string): Promise<void>;
  calibrations(): Promise<StoredCalibration[]>;
  deleteCalibration(id: string): Promise<void>;
  /** Oldest first. */
  placements(cal: string): Promise<StoredPlacement[]>;
  /** Saves the placement, touches the calibration, and returns the save time. */
  place(cal: string, p: PlaceInput): Promise<string>;
  unplace(cal: string, reviewer: string, employee: string): Promise<void>;
  clearReviewer(cal: string, reviewer: string): Promise<void>;
  notes(cal: string): Promise<StoredNote[]>;
  /** Saves a person's note for a date (touching the calibration), or deletes it when `text` is blank. */
  setNote(cal: string, employee: string, text: string): Promise<string>;
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

// ---------- Memory (tests, local dev) ----------

type MemoryData = {
  managers: Record<string, string>;
  calibrations: Record<string, { updatedAt: string; placements: Record<string, StoredPlacement>; notes?: Record<string, StoredNote> }>;
};

const pkey = (reviewer: string, employee: string) => JSON.stringify([reviewer, employee]);

/** Keeps data in memory. With `file`, loads from and saves to that JSON file so local data survives restarts. */
export class MemoryStore implements Store {
  private data: MemoryData = { managers: {}, calibrations: {} };
  private lastTime = 0;

  constructor(private readonly file?: string) {
    if (!file) return;
    try {
      this.data = JSON.parse(readFileSync(file, "utf8")) as MemoryData;
    } catch {
      // No file yet: start empty.
    }
  }

  private save() {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }

  /** Strictly increasing, so "oldest first" stays stable within one millisecond. */
  private now() {
    this.lastTime = Math.max(Date.now(), this.lastTime + 1);
    return new Date(this.lastTime).toISOString();
  }

  async managerOverrides() {
    return Object.entries(this.data.managers).map(([employee, manager]) => ({ employee, manager }));
  }

  async setManager(employee: string, manager: string) {
    this.data.managers[employee] = manager;
    this.save();
  }

  async calibrations() {
    return Object.entries(this.data.calibrations)
      .map(([id, c]) => ({ id, updatedAt: c.updatedAt, placements: Object.keys(c.placements).length }))
      .sort(byId);
  }

  async deleteCalibration(id: string) {
    delete this.data.calibrations[id];
    this.save();
  }

  async placements(cal: string) {
    return Object.values(this.data.calibrations[cal]?.placements ?? {}).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
  }

  async place(cal: string, p: PlaceInput) {
    const updatedAt = this.now();
    const c = (this.data.calibrations[cal] ??= { updatedAt, placements: {} });
    c.updatedAt = updatedAt;
    const { also, ...rest } = p;
    c.placements[pkey(p.reviewer, p.employee)] = { ...rest, ...(also?.length ? { also } : {}), updatedAt };
    this.save();
    return updatedAt;
  }

  async unplace(cal: string, reviewer: string, employee: string) {
    delete this.data.calibrations[cal]?.placements[pkey(reviewer, employee)];
    this.save();
  }

  async clearReviewer(cal: string, reviewer: string) {
    const c = this.data.calibrations[cal];
    if (!c) return;
    for (const [k, p] of Object.entries(c.placements)) if (p.reviewer === reviewer) delete c.placements[k];
    this.save();
  }

  async notes(cal: string) {
    return Object.values(this.data.calibrations[cal]?.notes ?? {});
  }

  async setNote(cal: string, employee: string, text: string) {
    const updatedAt = this.now();
    if (!text.trim()) {
      delete this.data.calibrations[cal]?.notes?.[employee];
    } else {
      const c = (this.data.calibrations[cal] ??= { updatedAt, placements: {} });
      c.updatedAt = updatedAt;
      (c.notes ??= {})[employee] = { employee, text, updatedAt };
    }
    this.save();
    return updatedAt;
  }
}

// ---------- Firestore (production) ----------
//
// calibrations/{YYYY-MM-DD}                      { updatedAt }
// calibrations/{YYYY-MM-DD}/placements/{id}      { reviewer, employee, box, x, y, also?, updatedAt }
// calibrations/{YYYY-MM-DD}/notes/{id}           { employee, text, updatedAt }
// managers/{id}                                  { employee, manager, updatedAt }
//
// Names go into document ids with encodeURIComponent, which never leaves a "/" (not allowed in an id)
// or a ":" (the separator), so every reviewer and person pair gets its own id.

type Firestore = import("firebase-admin/firestore").Firestore;

const docId = (...parts: string[]) => parts.map(encodeURIComponent).join(":");
const toIso = (v: unknown) =>
  v && typeof (v as { toDate?: unknown }).toDate === "function" ? (v as { toDate(): Date }).toDate().toISOString() : new Date(0).toISOString();

export class FirestoreStore implements Store {
  constructor(private readonly db: Firestore) {}

  /** The project's default database, or the one named in NINEBOX_FIRESTORE_DATABASE. */
  static async create(databaseId = process.env.NINEBOX_FIRESTORE_DATABASE?.trim()): Promise<FirestoreStore> {
    const { getFirestore } = await import("firebase-admin/firestore");
    const { adminApp } = await import("./admin.js");
    const app = await adminApp();
    return new FirestoreStore(databaseId ? getFirestore(app, databaseId) : getFirestore(app));
  }

  /** Deletes everything. Refuses the default database, which holds the real data. */
  async resetForTests() {
    if (this.db.databaseId === "(default)") throw new Error("Refusing to wipe the default Firestore database");
    await Promise.all(["calibrations", "managers"].map((c) => this.db.recursiveDelete(this.db.collection(c))));
  }

  private cal(id: string) {
    return this.db.collection("calibrations").doc(id);
  }

  async managerOverrides() {
    const snap = await this.db.collection("managers").get();
    return snap.docs.map((d) => ({ employee: String(d.get("employee")), manager: String(d.get("manager") ?? "") }));
  }

  async setManager(employee: string, manager: string) {
    const { FieldValue } = await import("firebase-admin/firestore");
    await this.db.collection("managers").doc(docId(employee)).set({ employee, manager, updatedAt: FieldValue.serverTimestamp() });
  }

  async calibrations() {
    const snap = await this.db.collection("calibrations").get();
    const rows = await Promise.all(
      snap.docs.map(async (d) => {
        const count = await d.ref.collection("placements").count().get();
        return { id: d.id, updatedAt: toIso(d.get("updatedAt")), placements: count.data().count };
      }),
    );
    return rows.sort(byId);
  }

  async deleteCalibration(id: string) {
    await this.db.recursiveDelete(this.cal(id));
  }

  async placements(cal: string) {
    const snap = await this.cal(cal).collection("placements").orderBy("updatedAt").get();
    return snap.docs.map((d) => ({
      reviewer: String(d.get("reviewer")),
      employee: String(d.get("employee")),
      box: String(d.get("box")),
      x: Number(d.get("x")),
      y: Number(d.get("y")),
      ...(Array.isArray(d.get("also")) && d.get("also").length ? { also: (d.get("also") as unknown[]).map(String) } : {}),
      updatedAt: toIso(d.get("updatedAt")),
    }));
  }

  async place(cal: string, p: PlaceInput) {
    const { FieldValue } = await import("firebase-admin/firestore");
    const ref = this.cal(cal);
    const batch = this.db.batch();
    batch.set(ref, { updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    // Firestore rejects undefined fields, so `also` is written only when there is one.
    const { also, ...rest } = p;
    batch.set(ref.collection("placements").doc(docId(p.reviewer, p.employee)), {
      ...rest,
      ...(also?.length ? { also } : {}),
      updatedAt: FieldValue.serverTimestamp(),
    });
    const [result] = await batch.commit();
    return result.writeTime.toDate().toISOString();
  }

  async unplace(cal: string, reviewer: string, employee: string) {
    await this.cal(cal).collection("placements").doc(docId(reviewer, employee)).delete();
  }

  async clearReviewer(cal: string, reviewer: string) {
    const snap = await this.cal(cal).collection("placements").where("reviewer", "==", reviewer).get();
    for (let i = 0; i < snap.docs.length; i += 400) {
      const batch = this.db.batch();
      for (const d of snap.docs.slice(i, i + 400)) batch.delete(d.ref);
      await batch.commit();
    }
  }

  async notes(cal: string) {
    const snap = await this.cal(cal).collection("notes").get();
    return snap.docs.map((d) => ({ employee: String(d.get("employee")), text: String(d.get("text") ?? ""), updatedAt: toIso(d.get("updatedAt")) }));
  }

  async setNote(cal: string, employee: string, text: string) {
    const ref = this.cal(cal).collection("notes").doc(docId(employee));
    if (!text.trim()) {
      const r = await ref.delete();
      return r.writeTime.toDate().toISOString();
    }
    const { FieldValue } = await import("firebase-admin/firestore");
    const batch = this.db.batch();
    batch.set(this.cal(cal), { updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    batch.set(ref, { employee, text, updatedAt: FieldValue.serverTimestamp() });
    const [result] = await batch.commit();
    return result.writeTime.toDate().toISOString();
  }
}

// ---------- Selection ----------

let shared: Promise<Store> | null = null;

/** Firestore when deployed or when NINEBOX_STORE=firestore; otherwise memory saved to .data/store.json. */
export function getStore(): Promise<Store> {
  if (!shared) {
    const useFirestore = isDeployed() || process.env.NINEBOX_STORE === "firestore";
    shared = useFirestore ? FirestoreStore.create() : Promise.resolve(new MemoryStore(process.env.NINEBOX_DATA_FILE ?? ".data/store.json"));
    shared.catch(() => {
      shared = null;
    });
  }
  return shared;
}

export function setStoreForTests(store: Store) {
  shared = Promise.resolve(store);
}
