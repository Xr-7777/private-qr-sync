import assert from "node:assert/strict";
import test from "node:test";
import QRCode from "qrcode";
import { decryptJson, encryptJson, randomSecret, validateSecureResponse } from "../src/shared/encoding.ts";
import { translate } from "../src/i18n.ts";
import { inviteFromParams, inviteToUri } from "../src/shared/invite.ts";
import { getCachedHash } from "../src/shared/manifest-cache.ts";
import { validateDeletionRecord } from "../src/shared/deletions.ts";
import { canPeerWrite, DEFAULT_PEER_POLICY, isPathSelected, normalizePolicy, normalizeScopes } from "../src/shared/policy.ts";
import { conflictPath, isSyncablePath, validateSyncPath } from "../src/shared/paths.ts";
import { shouldSyncRevision } from "../src/shared/revision.ts";
import { planSync } from "../src/shared/sync-plan.ts";

test("AES-GCM round trip rejects a different secret", async () => {
  const secret = randomSecret();
  const envelope = await encryptJson(secret, { note: "private" });
  assert.deepEqual(await decryptJson(secret, envelope), { note: "private" });
  await assert.rejects(() => decryptJson(randomSecret(), envelope));
});

test("interface text switches between Chinese and English with interpolation", () => {
  assert.equal(translate("en", "syncNow"), "Sync now");
  assert.equal(translate("zh", "syncNow"), "立即同步");
  assert.equal(translate("zh", "pairedStarting", { device: "Mac mini" }), "已与 Mac mini 配对，正在开始首次同步…");
});

test("pairing URI stays camera-friendly, round trips, and enforces expiry", () => {
  const invite = {
    version: 1,
    baseUrl: "http://192.168.1.2:27123",
    pairingId: "a".repeat(24),
    pairingSecret: randomSecret(),
    desktopName: "Home PC",
    vaultId: "Notes",
    expiresAt: Date.now() + 60_000,
  };
  const uriText = inviteToUri(invite);
  const uri = new URL(uriText);
  const params = Object.fromEntries(uri.searchParams);
  const decoded = inviteFromParams(params);
  assert.equal(decoded.baseUrl, invite.baseUrl);
  assert.equal(decoded.pairingId, invite.pairingId);
  assert.equal(decoded.pairingSecret, invite.pairingSecret);
  assert.equal(decoded.vaultId, invite.vaultId);
  assert.ok(uriText.length < 200);
  assert.ok(QRCode.create(uriText, { errorCorrectionLevel: "M" }).modules.size <= 61);
  assert.throws(() => inviteFromParams({ ...params, s: `${params.s}x` }));
  assert.throws(() => inviteFromParams({ ...params, h: "example.com:27123" }), /private IPv4/u);
  assert.throws(() => inviteFromParams({ ...params, h: "127.0.0.1:27123" }), /private IPv4/u);
});

test("encrypted responses are bound to one request and endpoint", () => {
  const response = { timestamp: 1000, requestNonce: "a".repeat(32), path: "/v1/read", payload: { ok: true } };
  assert.deepEqual(validateSecureResponse(response, "/v1/read", "a".repeat(32), 1000), { ok: true });
  assert.throws(() => validateSecureResponse(response, "/v1/write", "a".repeat(32), 1000), /does not match/u);
  assert.throws(() => validateSecureResponse(response, "/v1/read", "b".repeat(32), 1000), /does not match/u);
  assert.throws(() => validateSecureResponse(response, "/v1/read", "a".repeat(32), 999_999), /timestamp/u);
});

test("vault paths cannot escape or expose Obsidian configuration", () => {
  assert.equal(validateSyncPath("notes/today.md"), "notes/today.md");
  assert.equal(isSyncablePath("notes/today.md"), true);
  assert.equal(isSyncablePath(".obsidian/plugins/a/data.json"), false);
  assert.equal(isSyncablePath("../secret.txt"), false);
  assert.equal(isSyncablePath("C:/secret.txt"), false);
  assert.match(conflictPath("notes/today.md", "My iPhone", 1), /^\.private-qr-sync-conflicts\/1-My-iPhone\//u);
});

test("sync plan transfers missing files and preserves both sides on differences", () => {
  const local = [
    { path: "local.md", size: 1, mtime: 1, hash: "l" },
    { path: "changed.md", size: 1, mtime: 20, hash: "new-local" },
  ];
  const remote = [
    { path: "remote.md", size: 1, mtime: 1, hash: "r" },
    { path: "changed.md", size: 1, mtime: 10, hash: "old-remote" },
  ];
  assert.deepEqual(planSync(local, remote), [
    { kind: "upload", path: "changed.md", preserveExisting: true },
    { kind: "upload", path: "local.md", preserveExisting: false },
    { kind: "download", path: "remote.md", preserveExisting: false },
  ]);
});

test("sync plan sends the newer copy in either direction", () => {
  const phoneNewer = planSync(
    [{ path: "note.md", size: 2, mtime: 20, hash: "phone" }],
    [{ path: "note.md", size: 1, mtime: 10, hash: "computer" }],
  );
  const computerNewer = planSync(
    [{ path: "note.md", size: 1, mtime: 10, hash: "phone" }],
    [{ path: "note.md", size: 2, mtime: 20, hash: "computer" }],
  );
  assert.deepEqual(phoneNewer, [{ kind: "upload", path: "note.md", preserveExisting: true }]);
  assert.deepEqual(computerNewer, [{ kind: "download", path: "note.md", preserveExisting: true }]);
});

test("one-way sync treats the chosen source as authoritative without deleting target-only files", () => {
  const local = [
    { path: "shared.md", size: 1, mtime: 30, hash: "client" },
    { path: "client-only.md", size: 1, mtime: 30, hash: "client-only" },
  ];
  const remote = [{ path: "shared.md", size: 1, mtime: 10, hash: "host" }];
  assert.deepEqual(planSync(local, remote, [], [], "host-to-client", false), [
    { kind: "download", path: "shared.md", preserveExisting: true },
  ]);
  assert.deepEqual(planSync(local, remote, [], [], "client-to-host", false), [
    { kind: "upload", path: "client-only.md", preserveExisting: false },
    { kind: "upload", path: "shared.md", preserveExisting: true },
  ]);
});

test("new pairings default to host-to-client and never upload during the first sync", () => {
  assert.equal(DEFAULT_PEER_POLICY.mode, "host-to-client");
  assert.equal(normalizePolicy({ id: "peer", name: "Phone", secretName: "secret", createdAt: 1 }).mode, "host-to-client");
  assert.deepEqual(planSync(
    [{ path: "phone.md", size: 1, mtime: 30, hash: "phone" }],
    [{ path: "phone.md", size: 1, mtime: 10, hash: "host" }],
    [],
    [],
    DEFAULT_PEER_POLICY.mode,
    false,
  ), [{ kind: "download", path: "phone.md", preserveExisting: true }]);
});

test("host-to-client is a hard no-upload policy for both sync and transfer", () => {
  assert.equal(canPeerWrite({ ...DEFAULT_PEER_POLICY, mode: "host-to-client" }), false);
  assert.equal(canPeerWrite({ ...DEFAULT_PEER_POLICY, mode: "two-way" }), true);
});

test("one-way deletion follows only the configured source direction", () => {
  const local = [{ path: "note.md", hash: "local", mtime: 1, size: 1 }];
  const remote = [{ path: "note.md", hash: "remote", mtime: 1, size: 1 }];
  const localDeletion = [{ path: "note.md", deletedAt: 3, deviceName: "client" }];
  const remoteDeletion = [{ path: "note.md", deletedAt: 4, deviceName: "host" }];
  assert.deepEqual(planSync(local, remote, localDeletion, remoteDeletion, "host-to-client", true), [
    { kind: "delete-local", path: "note.md", deletion: remoteDeletion[0] },
  ]);
  assert.deepEqual(planSync(local, remote, localDeletion, remoteDeletion, "client-to-host", true), [
    { kind: "delete-remote", path: "note.md", deletion: localDeletion[0] },
  ]);
});

test("sync scopes select exact notes or whole folders and exclude Obsidian settings", () => {
  const scopes = normalizeScopes(["项目/", "学习/数学.md", "项目/"]);
  assert.deepEqual(scopes, ["学习/数学.md", "项目/"]);
  assert.equal(isPathSelected("项目/计划.md", scopes), true);
  assert.equal(isPathSelected("学习/数学.md", scopes), true);
  assert.equal(isPathSelected("学习/英语.md", scopes), false);
  assert.equal(isPathSelected(".obsidian/plugins/a/main.js", []), false);
});

test("sync plan propagates deletions but lets a newer file restore the path", () => {
  const deleted = { path: "note.md", deletedAt: 20, deviceName: "Mac" };
  assert.deepEqual(
    planSync([], [{ path: "note.md", size: 1, mtime: 10, hash: "old" }], [deleted], []),
    [{ kind: "delete-remote", path: "note.md", deletion: deleted }],
  );
  assert.deepEqual(
    planSync([{ path: "note.md", size: 1, mtime: 30, hash: "new" }], [], [deleted], []),
    [
      { kind: "clear-local-deletion", path: "note.md" },
      { kind: "upload", path: "note.md", preserveExisting: false },
    ],
  );
});

test("deletion records reject unsafe paths and implausible timestamps", () => {
  const record = { path: "notes/old.md", deletedAt: Date.now(), deviceName: "Mac" };
  assert.deepEqual(validateDeletionRecord(record), record);
  assert.throws(() => validateDeletionRecord({ ...record, path: ".obsidian/plugins/a/main.js" }));
  assert.throws(() => validateDeletionRecord({ ...record, deletedAt: Date.now() + 10 * 60 * 1000 }));
});

test("manifest cache reuses only an unchanged file hash", () => {
  const cached = { size: 10, mtime: 20, ctime: 30, hash: "same" };
  assert.equal(getCachedHash(cached, 10, 20, 30), "same");
  assert.equal(getCachedHash(cached, 11, 20, 30), undefined);
  assert.equal(getCachedHash(cached, 10, 21, 30), undefined);
  assert.equal(getCachedHash(cached, 10, 20, 31), undefined);
});

test("desktop revision triggers sync only after a change", () => {
  assert.equal(shouldSyncRevision(undefined, "first"), true);
  assert.equal(shouldSyncRevision("first", "first"), false);
  assert.equal(shouldSyncRevision("first", "second"), true);
});

