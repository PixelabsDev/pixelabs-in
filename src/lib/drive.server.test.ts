import { describe, expect, test, spyOn, afterEach } from "bun:test";
import * as drive from "./drive.server.ts";
import { DriveQuotaExceededError } from "./drive.server.ts";

const DAILY_UPLOAD_LIMIT_BYTES = 750 * 1024 * 1024 * 1024;

describe("checkDriveUploadQuota", () => {
  afterEach(() => {
    // Reset all mocks after each test
    spyOn(drive, "driveRecentUploadBytes").mockRestore();
  });

  test("does nothing when extraBytes <= 0", async () => {
    const mock = spyOn(drive, "driveRecentUploadBytes").mockResolvedValue(DAILY_UPLOAD_LIMIT_BYTES);

    await expect(drive.checkDriveUploadQuota(0)).resolves.toBeUndefined();
    await expect(drive.checkDriveUploadQuota(-100)).resolves.toBeUndefined();

    // driveRecentUploadBytes should not even be called if extraBytes <= 0
    expect(mock).not.toHaveBeenCalled();
  });

  test("allows upload when under the quota limit", async () => {
    const used = DAILY_UPLOAD_LIMIT_BYTES - 1000;
    const mock = spyOn(drive, "driveRecentUploadBytes").mockResolvedValue(used);

    // We are adding 500 bytes, which keeps us under the limit
    await expect(drive.checkDriveUploadQuota(500)).resolves.toBeUndefined();
    expect(mock).toHaveBeenCalledTimes(1);
  });

  test("allows upload when exactly at the quota limit", async () => {
    const used = DAILY_UPLOAD_LIMIT_BYTES - 1000;
    const mock = spyOn(drive, "driveRecentUploadBytes").mockResolvedValue(used);

    // We are adding exactly 1000 bytes, which puts us right at the limit
    await expect(drive.checkDriveUploadQuota(1000)).resolves.toBeUndefined();
    expect(mock).toHaveBeenCalledTimes(1);
  });

  test("throws DriveQuotaExceededError when over the quota limit", async () => {
    const used = DAILY_UPLOAD_LIMIT_BYTES - 1000;
    const mock = spyOn(drive, "driveRecentUploadBytes").mockResolvedValue(used);

    // We are adding 1001 bytes, which puts us over the limit
    await expect(drive.checkDriveUploadQuota(1001)).rejects.toThrow(DriveQuotaExceededError);
    expect(mock).toHaveBeenCalledTimes(1);
  });

  test("throws DriveQuotaExceededError when already at the quota limit and adding more", async () => {
    const used = DAILY_UPLOAD_LIMIT_BYTES;
    const mock = spyOn(drive, "driveRecentUploadBytes").mockResolvedValue(used);

    // Already at limit, adding 1 byte
    await expect(drive.checkDriveUploadQuota(1)).rejects.toThrow(DriveQuotaExceededError);
    expect(mock).toHaveBeenCalledTimes(1);
  });
});
