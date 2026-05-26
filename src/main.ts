import { Debouncer, Notice, Plugin, TFile, debounce } from "obsidian";
import {
  DEFAULT_SETTINGS,
  Settings,
  SpectaclesSyncPluginLike,
  SpectaclesSyncSettingTab,
} from "./settings";
import { serializeVault } from "./vault-serializer";
import { uploadVault, deleteVault } from "./sync-client";
import { deriveKey, deriveVaultId, encryptJson } from "./e2e";

export default class SpectaclesSyncPlugin extends Plugin implements SpectaclesSyncPluginLike {
  settings!: Settings;
  private autoSync!: Debouncer<[], void>;

  async onload(): Promise<void> {
    await this.loadSettings();

    this.addCommand({
      id: "sync-vault",
      name: "Sync vault to Spectacles",
      callback: () => this.syncVault(),
    });

    this.addCommand({
      id: "delete-remote-data",
      name: "Delete remote Spectacles data",
      callback: () => this.deleteRemoteData(),
    });

    this.addRibbonIcon("glasses", "Sync vault to Spectacles", () => this.syncVault());
    this.addSettingTab(new SpectaclesSyncSettingTab(this.app, this));

    this.autoSync = debounce(() => this.syncVault(), 30000, true);
    this.registerEvent(
      this.app.vault.on("modify", (file) => {
        if (this.settings.autoSyncOnSave && file instanceof TFile && file.extension === "md") {
          this.autoSync();
        }
      })
    );
  }

  async syncVault(): Promise<void> {
    try {
      if (!this.settings.password) {
        new Notice("Set a password in Spectacles Sync settings first.");
        return;
      }

      new Notice("Spectacles Sync: encrypting vault…");
      const payload = await serializeVault(this.app, this.settings);
      const key = deriveKey(this.settings.password);
      const vaultId = deriveVaultId(this.settings.password);
      const envelope = encryptJson(JSON.stringify(payload), key);

      await uploadVault(this.settings.backendUrl, {
        vaultId,
        nonce: envelope.nonce,
        ciphertext: envelope.ciphertext,
      });

      this.settings.lastSyncAt = Date.now();
      await this.saveSettings();
      new Notice(`Synced ✓ — ${payload.stats.noteCount} notes. Enter your password on Spectacles to view.`);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      new Notice(`Spectacles Sync failed: ${message}`);
    }
  }

  async deleteRemoteData(): Promise<void> {
    try {
      if (!this.settings.password) {
        new Notice("Set your password first — it identifies which remote data to delete.");
        return;
      }
      const vaultId = deriveVaultId(this.settings.password);
      await deleteVault(this.settings.backendUrl, vaultId);
      this.settings.lastSyncAt = null;
      await this.saveSettings();
      new Notice("Remote vault data deleted.");
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      new Notice(`Delete failed: ${message}`);
    }
  }

  private async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}
